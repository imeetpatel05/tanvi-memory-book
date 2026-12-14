// Studio: open to everyone (the ✨ button) for adding photos and videos.
// The owner unlocks the rest (deleting, wishes, people, book details) with the
// owner key at the bottom of the Memories tab; that device stays unlocked.
// Every change redraws the book (refreshBook).
const SETTINGS = ['brideName', 'groomName', 'weddingDate', 'story', 'letter', 'letterFrom', 'quotes'];
let wishes = [];
let memories = [];
let studioLoaded = false;
const isOwner = () => document.body.classList.contains('editing');

// ---------- Owner key ----------
$('owner-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const word = $('owner-word').value;
  if (!word.trim()) return;
  try {
    await api('/api/admin/login', { method: 'POST', body: { password: word } });
    $('owner-word').value = '';
    $('owner-key').open = false;
    petals(24);
    enableEditing(true);
  } catch (err) {
    const f = $('owner-form');
    f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
    $('owner-msg').textContent = err.status === 429 ? err.message : 'That key did not work.';
    $('owner-word').select();
  }
});

// ---------- Owner mode ----------
function enableEditing(open) {
  document.body.classList.add('editing');
  $('book-link').value = location.origin + '/';
  $('guest-link').value = location.origin + '/#wish';
  studioLoaded = false;
  if (bookData) render(bookData);
  if (open) openStudio();
  else if ($('studio').classList.contains('open')) loadStudio();
}

async function loadStudio() {
  if (studioLoaded) return;
  studioLoaded = true;
  try { await (isOwner() ? Promise.all([loadWishes(), loadMemories(), loadSettings()]) : loadMemories()); }
  catch (err) { studioLoaded = false; if (err.status === 401) lockStudio(); }
}

function openStudio(tab) {
  loadStudio();
  if (!isOwner()) tab = 'album';
  if (tab) selectTab(tab);
  if (!$('studio').classList.contains('open')) pushOverlay(hideStudio);
  $('studio').classList.add('open');
  $('studio').setAttribute('aria-hidden', 'false');
  $('studio-scrim').classList.add('open');
  document.body.classList.add('no-scroll');
}
const STUDIO_INTRO = document.querySelector('.studio-intro')?.innerHTML || '';
function closeStudio() {
  if ($('studio').classList.contains('open')) closeOverlay(hideStudio);
}
function hideStudio() {
  $('studio').classList.remove('open');
  $('studio').setAttribute('aria-hidden', 'true');
  $('studio-scrim').classList.remove('open');
  if (!(typeof Album !== 'undefined' && Album.isOpen())) document.body.classList.remove('no-scroll');
  if (location.hash === '#studio') history.replaceState(null, '', location.pathname);
  // Back to the general wording after adding to one event's album.
  const intro = document.querySelector('.studio-intro.event');
  if (intro) { intro.classList.remove('event'); intro.innerHTML = STUDIO_INTRO; }
}
$('dock-studio').addEventListener('click', () => openStudio());
$('studio-close').addEventListener('click', () => closeStudio());
$('studio-scrim').addEventListener('click', () => closeStudio());
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('studio').classList.contains('open') && !document.querySelector('.lightbox:not(.hidden)')) closeStudio();
});

async function lockStudio() {
  await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
  document.body.classList.remove('editing');
  studioLoaded = false;
  selectTab('album');
  loadStudio();
  if (bookData) render(bookData);
}
$('studio-lock').addEventListener('click', lockStudio);

// ---------- Tabs & copy ----------
function selectTab(tab) {
  document.querySelectorAll('.studio-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.studio [data-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.panel !== tab));
  $('studio').querySelector('.studio-body').scrollTop = 0;
  document.dispatchEvent(new CustomEvent('studio-tab', { detail: tab }));
}
document.querySelectorAll('.studio-tabs button').forEach((btn) => btn.addEventListener('click', () => selectTab(btn.dataset.tab)));

document.querySelectorAll('[data-copy]').forEach((btn) =>
  btn.addEventListener('click', async () => {
    const input = $(btn.dataset.copy);
    try { await navigator.clipboard.writeText(input.value); } catch { input.select(); document.execCommand('copy'); }
    btn.textContent = 'Copied ✓';
    setTimeout(() => (btn.textContent = 'Copy'), 1500);
  }));

// ---------- Stats ----------
function updateStats() {
  $('stat-wishes').textContent = isOwner() ? wishes.length : (bookData?.wishes.length || 0);
  $('stat-photos').textContent = wishes.reduce((n, w) => n + w.photos.length, 0);
  $('stat-voice').textContent = wishes.filter((w) => w.voice).length;
  $('stat-album').textContent = memories.filter((m) => m.type === 'image').length;
  $('stat-videos').textContent = memories.filter((m) => m.type === 'video').length;
}

// ---------- Wishes ----------
async function loadWishes() {
  wishes = await api('/api/admin/wishes');
  renderWishes();
}

function renderWishes() {
  updateStats();
  const list = $('wish-list');
  if (!wishes.length) {
    list.replaceChildren(el('div', { class: 'card empty' }, 'No wishes yet. Share the "Leave a wish" link from Details.'));
    return;
  }
  list.replaceChildren(...wishes.map((w) => el('div', { class: `card admin-wish${w.hidden ? ' is-hidden' : ''}` },
    el('div', { class: 'meta' },
      el('div', {},
        el('strong', {}, w.name), w.relation ? el('span', { class: 'muted' }, ` · ${w.relation}`) : null, ' ',
        w.hidden ? el('span', { class: 'tag' }, ' Hidden') : null),
      el('span', { class: 'muted small' }, formatDate(w.createdAt))),
    w.message ? el('div', { style: 'white-space:pre-line' }, w.message) : null,
    w.photos.length ? el('div', { class: 'previews' }, w.photos.map((p) =>
      el('a', { class: 'thumb', href: '#', onclick: (e) => { e.preventDefault(); openLightbox(w.photos.map((x) => ({ src: `/uploads/${x}`, caption: `From ${w.name}` })), w.photos.indexOf(p)); } }, el('img', { src: `/uploads/${p}`, alt: '', loading: 'lazy' })))) : null,
    w.voice ? el('audio', { controls: true, preload: 'none', src: `/uploads/${w.voice}` }) : null,
    el('div', { class: 'row' },
      el('button', { type: 'button', class: 'btn ghost small', onclick: () => toggleHidden(w) }, w.hidden ? 'Show in book' : 'Hide from book'),
      el('button', { type: 'button', class: 'btn danger small', onclick: () => deleteWish(w) }, 'Delete')))));
}

async function toggleHidden(w) {
  try {
    const updated = await api(`/api/admin/wishes/${w.id}`, { method: 'PATCH', body: { hidden: !w.hidden } });
    Object.assign(w, updated);
    renderWishes();
    refreshBook();
  } catch (err) { alert(err.message); }
}

async function deleteWish(w) {
  if (!confirm(`Delete the wish from ${w.name}? This can't be undone.`)) return;
  try {
    await api(`/api/admin/wishes/${w.id}`, { method: 'DELETE' });
    wishes = wishes.filter((x) => x.id !== w.id);
    renderWishes();
    refreshBook();
  } catch (err) { alert(err.message); }
}

// ---------- Memories (bulk photo + video upload) ----------
const PARALLEL = 3;
// Limits come from the server (smaller when photos are stored in Cloudinary's free plan).
const memLimits = () => bookData?.limits || { photoMB: 50, videoMB: 2048 };
const fmtLimit = (mb) => (mb >= 1024 ? `${Math.round(mb / 1024)} GB` : `${mb} MB`);

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|3gp)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
let picked = [];
let memFilter = '';
let uploading = null; // { xhrs:Set, cancelled }

const isVideoFile = (f) => f.type.startsWith('video/') || VIDEO_EXT.test(f.name);
const isImageFile = (f) => /^image\/(jpeg|png|webp|gif)$/.test(f.type) || (!f.type && IMAGE_EXT.test(f.name));
const fmtSize = (b) => (b > 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1024 ** 2))} MB`);

function pickFiles(list) {
  const skipped = [];
  for (const f of list) {
    const { videoMB } = memLimits();
    if (isVideoFile(f)) { if (f.size > videoMB * 1024 * 1024) skipped.push(`${f.name} (over ${fmtLimit(videoMB)})`); else picked.push(f); }
    else if (isImageFile(f)) { if (f.size > 50 * 1024 * 1024) skipped.push(`${f.name} (over 50 MB)`); else picked.push(f); }
    else skipped.push(`${f.name} (${/\.hei[cf]$/i.test(f.name) ? 'HEIC: export as JPG first' : 'not a photo or video'})`);
  }
  updatePickText();
  if (skipped.length) showMsg($('mem-msg'), `Skipped ${skipped.length}: ${skipped.slice(0, 5).join(', ')}${skipped.length > 5 ? '…' : ''}`);
  else showMsg($('mem-msg'), '');
}

function updatePickText() {
  const box = $('mem-pick-text');
  if (!picked.length) {
    box.replaceChildren(el('b', {}, 'Drop photos & videos here'), el('br'), el('span', { class: 'muted small' }, 'or tap to choose'));
    return;
  }
  const v = picked.filter(isVideoFile).length, p = picked.length - v;
  const total = picked.reduce((n, f) => n + f.size, 0);
  box.replaceChildren(
    el('b', {}, [p && `${p} photo${p > 1 ? 's' : ''}`, v && `${v} video${v > 1 ? 's' : ''}`].filter(Boolean).join(' + ')),
    el('br'), el('span', { class: 'muted small' }, `${fmtSize(total)} · drop or tap to add more · `),
    el('a', { href: '#', class: 'small', onclick: (e) => { e.preventDefault(); picked = []; updatePickText(); } }, 'clear'));
}

$('mem-files').addEventListener('change', () => { pickFiles([...$('mem-files').files]); $('mem-files').value = ''; });
const drop = $('mem-drop');
['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => pickFiles([...e.dataTransfer.files]));

window.addEventListener('beforeunload', (e) => { if (uploading) { e.preventDefault(); e.returnValue = ''; } });
$('mem-cancel').addEventListener('click', () => {
  if (!uploading) return;
  uploading.cancelled = true;
  uploading.xhrs.forEach((x) => x.abort());
});

$('mem-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (uploading) return;
  if (!picked.length) return showMsg($('mem-msg'), 'Choose some photos or videos first.');
  const files = picked;
  const chapter = $('mem-chapter').value.trim();
  const by = $('mem-by').value.trim();
  try { if (by) localStorage.setItem('memorybook-name', by); } catch {}
  const totalBytes = files.reduce((n, f) => n + f.size, 0) || 1;
  const loaded = new Map();
  let done = 0, next = 0;
  const failed = [], stopped = [];
  uploading = { xhrs: new Set(), cancelled: false };

  showMsg($('mem-msg'), '');
  $('mem-btn').disabled = true;
  $('mem-status').classList.remove('hidden');
  const paint = () => {
    const bytes = [...loaded.values()].reduce((a, b) => a + b, 0);
    const pct = Math.min(100, Math.round((bytes / totalBytes) * 100));
    $('mem-bar').style.width = `${pct}%`;
    $('mem-status-text').textContent = `Uploading ${Math.min(done + 1, files.length)} of ${files.length} · ${pct}%`;
  };
  paint();

  async function sendOne(file) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const fd = new FormData();
      fd.append('chapter', chapter);
      fd.append('by', by);
      fd.append('memories', isImageFile(file) ? await shrinkPhoto(file, memLimits().photoMB) : file);
      let xhr;
      try {
        const added = await upload('/api/memories', fd, (p) => { loaded.set(file, p * file.size); paint(); }, (x) => { xhr = x; uploading.xhrs.add(x); });
        memories.push(...added);
        return;
      } catch (err) {
        if (err.aborted || !err.network || attempt === 3) throw err;
        await new Promise((r) => setTimeout(r, 1500 * attempt)); // brief pause, then retry
      } finally {
        uploading.xhrs.delete(xhr);
      }
    }
  }

  async function worker() {
    while (next < files.length && !uploading.cancelled) {
      const file = files[next++];
      try { await sendOne(file); }
      catch (err) { if (err.aborted) stopped.push(file); else failed.push({ file, reason: err.message }); }
      loaded.set(file, file.size);
      done++;
      paint();
      if (done % 5 === 0) renderMemories();
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, files.length) }, worker));

  const wasCancelled = uploading.cancelled;
  uploading = null;
  picked = failed.map((f) => f.file).concat(stopped, files.slice(next));
  updatePickText();
  $('mem-btn').disabled = false;
  $('mem-status').classList.add('hidden');
  await loadMemories();
  refreshBook();
  if (failed.length) {
    showMsg($('mem-msg'), `${failed.length} didn't upload (they're still selected, press Upload to retry): ${failed.slice(0, 3).map((f) => `${f.file.name}: ${f.reason}`).join('; ')}`);
  } else if (wasCancelled) {
    showMsg($('mem-msg'), `Stopped. ${picked.length} file${picked.length === 1 ? '' : 's'} not uploaded yet are still selected.`, 'ok');
  } else {
    showMsg($('mem-msg'), `Added ${files.length} memor${files.length === 1 ? 'y' : 'ies'}${chapter ? ` to "${chapter}"` : ''} ✓ Thank you! They're in the Memories slideshow now.`, 'ok');
    petals(14);
  }
});

async function loadMemories() {
  memories = isOwner() ? await api('/api/admin/memories') : (await api('/api/book')).memories;
  renderMemories();
}

function renderMemories() {
  updateStats();
  const groups = groupByChapter(memories);
  $('mem-chapters').replaceChildren(...groups.filter((g) => g.chapter !== 'More memories').map((g) => el('option', { value: g.chapter })));
  if (memFilter && !groups.some((g) => g.chapter === memFilter)) memFilter = '';
  $('mem-filter').replaceChildren(
    groups.length > 1 ? el('button', { type: 'button', class: `chip${memFilter ? '' : ' active'}`, onclick: () => { memFilter = ''; renderMemories(); } }, `All (${memories.length})`) : null,
    ...(groups.length > 1 ? groups : []).map((g) => el('button', {
      type: 'button', class: `chip${memFilter === g.chapter ? ' active' : ''}`,
      onclick: () => { memFilter = g.chapter; renderMemories(); },
    }, `${g.chapter} (${g.items.length})`)));
  const shown = memFilter ? memories.filter((m) => (m.chapter || 'More memories') === memFilter) : memories;
  $('mem-count').textContent = memories.length ? `${shown.length} shown` : '';
  if (!memories.length) {
    $('mem-grid').replaceChildren(el('div', { class: 'card empty', style: 'grid-column:1/-1' }, 'No memories yet. Drop some photos and videos above.'));
    return;
  }
  $('mem-grid').replaceChildren(...shown.slice().reverse().map((m) => el('figure', {},
    m.type === 'video'
      ? [lazyVideo(`/uploads/${m.file}`), el('span', { class: 'video-badge' }, '▶')]
      : el('img', { src: thumb(`/uploads/${m.file}`), alt: '', loading: 'lazy' }),
    el('figcaption', {}, m.chapter || '—'),
    el('div', { class: 'tile-actions' },
      el('button', { type: 'button', title: 'Move to another chapter', onclick: () => moveMemory(m) }, '✎'),
      el('button', { type: 'button', title: 'Delete', onclick: () => deleteMemory(m) }, '🗑')))));
}

async function moveMemory(m) {
  const chapter = prompt('Chapter for this memory:', m.chapter || '');
  if (chapter === null) return;
  try {
    Object.assign(m, await api(`/api/admin/memories/${m.id}`, { method: 'PATCH', body: { chapter } }));
    renderMemories();
    refreshBook();
  } catch (err) { alert(err.message); }
}

async function deleteMemory(m) {
  if (!confirm(`Delete this ${m.type === 'video' ? 'video' : 'photo'}? This can't be undone.`)) return;
  try {
    await api(`/api/admin/memories/${m.id}`, { method: 'DELETE' });
    memories = memories.filter((x) => x.id !== m.id);
    renderMemories();
    refreshBook();
  } catch (err) { alert(err.message); }
}

// ---------- Settings ----------
async function loadSettings() {
  const s = await api('/api/admin/settings');
  SETTINGS.forEach((k) => ($(`s-${k}`).value = s[k] || ''));
  renderMusic(s);
}

// ---------- Background music ----------
function renderMusic(s) {
  $('music-current').textContent = s.music ? `Now playing: ${s.musicName || 'your song'}` : 'No song chosen yet.';
  $('music-player').classList.toggle('hidden', !s.music);
  if (s.music) $('music-player').src = `/uploads/${s.music}`;
  else $('music-player').removeAttribute('src');
  $('music-remove').classList.toggle('hidden', !s.music);
}

$('music-file').addEventListener('change', async () => {
  const f = $('music-file').files[0];
  $('music-file').value = '';
  if (!f) return;
  if (f.size > 30 * 1024 * 1024) return showMsg($('music-msg'), 'That song is over 30 MB.');
  const fd = new FormData();
  fd.append('music', f);
  const prog = $('music-progress');
  prog.classList.remove('hidden');
  showMsg($('music-msg'), '');
  try {
    renderMusic(await upload('/api/admin/music', fd, (p) => (prog.firstElementChild.style.width = `${Math.round(p * 100)}%`)));
    showMsg($('music-msg'), 'Song added ✓', 'ok');
    refreshBook();
  } catch (err) {
    showMsg($('music-msg'), err.message);
  } finally {
    prog.classList.add('hidden');
  }
});

$('music-remove').addEventListener('click', async () => {
  if (!confirm('Remove the background music?')) return;
  try { renderMusic(await api('/api/admin/music', { method: 'DELETE' })); refreshBook(); }
  catch (err) { showMsg($('music-msg'), err.message); }
});

$('settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(SETTINGS.map((k) => [k, $(`s-${k}`).value]));
  try {
    await api('/api/admin/settings', { method: 'PUT', body });
    showMsg($('settings-msg'), 'Saved ✓', 'ok');
    refreshBook();
  } catch (err) {
    showMsg($('settings-msg'), err.message);
  }
});



try { $('mem-by').value = localStorage.getItem('memorybook-name') || ''; } catch {}

// Deleting many: open the album in select mode (on the chapter being viewed here).
$('mem-bulk').addEventListener('click', () => {
  const chapter = memFilter && memFilter !== 'More memories' ? memFilter : '';
  // Wait until closing the Studio has gone through the browser history,
  // so the album's own Back entry is not swallowed by it.
  let done = false;
  const go = () => { if (done) return; done = true; Album.open({ album: chapter, select: true }); };
  window.addEventListener('popstate', () => setTimeout(go, 0), { once: true });
  setTimeout(go, 700);
  closeStudio();
});
