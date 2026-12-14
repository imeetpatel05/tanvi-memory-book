// Shared album: everyone's photos and videos in one place, like a shared
// Google Photos album. Anyone with the link can look, add, download, and
// remove what they added themselves (the owner can remove anything).
//  - Photos view: newest first, grouped by the day they were added
//  - Albums view: one folder per chapter ("Haldi", "Goa trip"...)
//  - Filter by who added them, select several to download or remove
//  - Drop files anywhere on it to add them
const Album = (() => {
  let box = null, view = 'photos', albumF = '', byF = '', selecting = false, toastTimer = 0;
  let visible = [], lastPicked = -1; // what the Photos view shows, in order (for Select all and shift-click)
  let pending = null; // removal waiting for its Undo time: { ids:Set, timer }
  const sel = new Set();
  const NO_NAME = 'Someone';
  const mems = () => (bookData ? bookData.memories.filter((m) => !pending || !pending.ids.has(m.id)) : []);
  const owner = () => document.body.classList.contains('editing');
  const canRemove = (m) => m.mine || owner();
  const isOpen = () => !!box && !box.classList.contains('hidden');
  const src = (m) => `/uploads/${m.file}`;
  const names = (list) => [...new Set(list.map((m) => m.by || NO_NAME))];

  function build() {
    const btn = (cls, icon, label, onclick, title) => el('button', { type: 'button', class: cls, onclick, title: title || label }, icon, el('span', {}, ` ${label}`));
    box = el('div', { class: 'gallery salbum hidden', role: 'dialog', 'aria-label': 'Shared album' },
      el('div', { class: 'g-head' },
        el('button', { type: 'button', class: 'g-back', onclick: () => (albumF ? (albumF = '', paint()) : close()) }, '←'),
        el('div', { class: 'g-titles' }, el('div', { class: 'g-title' }), el('div', { class: 'g-count muted small' })),
        btn('btn ghost small sa-selbtn', '☑', 'Select', () => setSelecting(!selecting)),
        btn('btn ghost small', '🔗', 'Invite', invite, 'Share the album link'),
        btn('btn small', '＋', 'Add', () => add())),
      el('div', { class: 'sa-tabs', role: 'tablist' },
        el('button', { type: 'button', 'data-v': 'photos', onclick: () => { view = 'photos'; paint(); } }, '🖼️ Photos'),
        el('button', { type: 'button', 'data-v': 'albums', onclick: () => { view = 'albums'; albumF = ''; paint(); } }, '📁 Albums')),
      el('div', { class: 'chips g-chips sa-people' }),
      el('div', { class: 'sa-body' }),
      el('div', { class: 'sa-bar hidden' },
        el('button', { type: 'button', class: 'sa-x', title: 'Stop selecting', 'aria-label': 'Stop selecting', onclick: () => setSelecting(false) }, '✕'),
        el('span', { class: 'sa-n' }),
        el('button', { type: 'button', class: 'btn ghost small sa-all', onclick: selectAll }, 'Select all'),
        el('button', { type: 'button', class: 'btn ghost small sa-dl', title: 'Download', onclick: downloadSelected }, '⬇', el('span', {}, ' Download')),
        el('button', { type: 'button', class: 'btn small sa-del', onclick: removeSelected }, '🗑 Delete')),
      el('div', { class: 'sa-drop', 'aria-hidden': 'true' }, el('div', {}, '📸', el('b', {}, 'Drop to add to the album'))),
      el('div', { class: 'sa-toast', role: 'status' }, el('span', { class: 'sa-toast-t' }), el('button', { type: 'button', class: 'sa-toast-b hidden' })));
    document.body.append(box);

    // Drop photos anywhere on the album.
    let depth = 0;
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    box.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; box.classList.add('dropping'); });
    box.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    box.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; box.classList.remove('dropping'); } });
    box.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); depth = 0; box.classList.remove('dropping');
      add([...e.dataTransfer.files]);
    });
  }

  function open(opts = {}) {
    if (!bookData) return;
    if (!box) build();
    view = opts.view || 'photos'; albumF = opts.album || ''; byF = ''; selecting = false; sel.clear();
    paint();
    if (opts.select) setSelecting(true);
    if (!isOpen()) pushOverlay(hide);
    box.classList.remove('hidden');
    box.scrollTop = 0;
    document.body.classList.add('no-scroll');
    requestAnimationFrame(() => box.classList.add('open'));
    if (memShow) memShow.pause();
  }
  function close() { if (isOpen()) closeOverlay(hide); }
  function hide() {
    box.classList.remove('open');
    setTimeout(() => box.classList.add('hidden'), 250);
    if (!document.querySelector('.studio.open, .sheet-wrap:not(.hidden)')) document.body.classList.remove('no-scroll');
    if (memShow) memShow.play();
  }

  // ---------- Drawing ----------
  function paint() {
    if (!box) return;
    const all = mems();
    for (const id of [...sel]) if (!all.some((m) => m.id === id)) sel.delete(id);
    const people = names(all);
    box.querySelector('.g-title').textContent = albumF ? `📁 ${albumF}` : 'Shared album';
    const inAlbum = albumF ? all.filter((m) => (m.chapter || 'More memories') === albumF) : all;
    box.querySelector('.g-count').textContent = !inAlbum.length ? 'No photos yet'
      : `${plural(inAlbum.length, 'photo & video', 'photos & videos')} · added by ${plural(names(inAlbum).length, 'person', 'people')}`;
    box.querySelectorAll('.sa-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.v === view));
    box.querySelector('.sa-tabs').classList.toggle('hidden', !!albumF);
    box.classList.toggle('selecting', selecting);
    box.querySelector('.sa-selbtn').classList.toggle('hidden', view !== 'photos' || !inAlbum.length);

    // "Added by" chips
    const chips = box.querySelector('.sa-people');
    const counts = new Map();
    for (const m of inAlbum) counts.set(m.by || NO_NAME, (counts.get(m.by || NO_NAME) || 0) + 1);
    if (byF && !counts.has(byF)) byF = '';
    chips.classList.toggle('hidden', view !== 'photos' || counts.size < 2);
    chips.replaceChildren(
      el('button', { type: 'button', class: `chip${byF ? '' : ' active'}`, onclick: () => { byF = ''; paint(); } }, 'Everyone'),
      ...[...counts].sort((a, b) => b[1] - a[1]).map(([name, n]) => el('button', {
        type: 'button', class: `chip${byF === name ? ' active' : ''}`, onclick: () => { byF = byF === name ? '' : name; paint(); },
      }, el('span', { class: 'sa-av' }, name[0].toUpperCase()), `${name} (${n})`)));

    const body = box.querySelector('.sa-body');
    if (!all.length) {
      body.replaceChildren(el('div', { class: 'sa-empty' },
        el('div', { class: 'sa-empty-icon' }, '📸'),
        el('h3', {}, 'No photos yet'),
        el('p', { class: 'muted' }, 'Be the first to add a memory. Everyone with the link can add theirs too.'),
        el('button', { type: 'button', class: 'btn', onclick: () => add() }, '＋ Add photos & videos')));
    } else if (albumF && !inAlbum.length) {
      body.replaceChildren(el('div', { class: 'sa-empty' },
        el('div', { class: 'sa-empty-icon' }, '📁'),
        el('h3', {}, `No photos from ${albumF} yet`),
        el('p', { class: 'muted' }, 'Be the first to add one. They go straight into this album.'),
        el('button', { type: 'button', class: 'btn', onclick: () => add() }, `＋ Add photos & videos from ${albumF}`)));
    } else if (view === 'albums') {
      body.replaceChildren(paintAlbums(all));
    } else {
      body.replaceChildren(...paintPhotos(byF ? inAlbum.filter((m) => (m.by || NO_NAME) === byF) : inAlbum));
    }
    paintBar();
  }

  function dayLabel(d) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const diff = Math.round((today - day) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
  }

  function paintPhotos(list) {
    const sorted = list.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    visible = sorted;
    const items = sorted.map((m) => ({
      src: src(m), type: m.type, download: `/download/${m.id}`,
      caption: [m.chapter, m.by && `added by ${m.by}`].filter(Boolean).join(' · '),
    }));
    const groups = new Map();
    sorted.forEach((m, i) => {
      const d = m.createdAt ? new Date(m.createdAt) : new Date(0);
      const key = m.createdAt ? d.toDateString() : 'earlier';
      if (!groups.has(key)) groups.set(key, { label: m.createdAt ? dayLabel(d) : 'Earlier', list: [] });
      groups.get(key).list.push([m, i]);
    });
    return [...groups.values()].map((g) => {
      const who = names(g.list.map(([m]) => m));
      const ids = g.list.map(([m]) => m.id);
      const dayBtn = el('button', { type: 'button', class: 'sa-daysel', title: 'Select this whole day', 'aria-label': `Select all from ${g.label}`, onclick: () => {
        const all = ids.every((id) => sel.has(id));
        if (!selecting) setSelecting(true);
        ids.forEach((id) => (all ? sel.delete(id) : sel.add(id)));
        syncTiles();
      } }, '✓');
      return el('section', { class: 'sa-day', 'data-ids': ids.join(' ') },
        el('h3', {}, dayBtn, g.label, el('span', { class: 'muted' }, ` · ${who.slice(0, 3).join(', ')}${who.length > 3 ? ` +${who.length - 3}` : ''}`)),
        el('div', { class: 'album g-grid' }, ...g.list.map(([m, i]) => tile(m, i, items))));
    });
  }

  function tile(m, i, items) {
    const fig = el('figure', {
      class: `sa-tile${m.type === 'video' ? ' is-video' : ''}${sel.has(m.id) ? ' sel' : ''}`,
      'data-id': m.id,
      title: m.by ? `Added by ${m.by}` : '',
      onclick: (e) => {
        if (e.shiftKey && (selecting || lastPicked >= 0)) { if (!selecting) setSelecting(true); pickRange(i); return; }
        if (selecting) toggle(m, fig, i); else openLightbox(items, i);
      },
    },
    m.type === 'video'
      ? [lazyVideo(src(m)), el('span', { class: 'video-badge' }, '▶')]
      : el('img', { src: thumb(src(m)), alt: m.chapter || '', loading: 'lazy' }),
    el('span', { class: 'sa-check', 'aria-hidden': 'true' }, '✓'),
    m.mine ? el('span', { class: 'sa-mine', title: 'You added this' }, 'yours') : null);
    // Long-press (phones) or right-click starts selecting, like Google Photos.
    let pressTimer = 0;
    fig.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') pressTimer = setTimeout(() => { pressTimer = -1; if (!selecting) setSelecting(true); toggle(m, fig, i); }, 500); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => fig.addEventListener(t, () => { if (pressTimer > 0) clearTimeout(pressTimer); }));
    fig.addEventListener('click', (e) => { if (pressTimer === -1) { e.stopImmediatePropagation(); pressTimer = 0; } }, true);
    fig.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!selecting) setSelecting(true); toggle(m, fig, i); });
    return fig;
  }

  function paintAlbums(all) {
    const groups = groupByChapter(all).sort((a, b) => b.items.length - a.items.length);
    const cover = (list) => {
      const img = list.slice().reverse().find((m) => m.type === 'image');
      return img ? el('img', { src: thumb(src(img), 600), alt: '', loading: 'lazy' }) : lazyVideo(src(list[list.length - 1]));
    };
    const card = (title, list, onclick) => el('button', { type: 'button', class: 'sa-card', onclick },
      el('div', { class: 'sa-cover' }, cover(list)),
      el('div', { class: 'sa-card-t' }, title),
      el('div', { class: 'muted small' }, `${plural(list.length, 'item')} · ${plural(names(list).length, 'person', 'people')}`));
    return el('div', { class: 'sa-cards' },
      card('All photos', all, () => { view = 'photos'; paint(); }),
      ...groups.map((g) => card(g.chapter, g.items, () => { albumF = g.chapter; view = 'photos'; box.scrollTop = 0; paint(); })),
      el('button', { type: 'button', class: 'sa-card sa-new', onclick: () => add(null, true) },
        el('div', { class: 'sa-cover' }, '＋'), el('div', { class: 'sa-card-t' }, 'New album'), el('div', { class: 'muted small' }, 'Haldi, Goa trip, Childhood…')));
  }

  // ---------- Selecting ----------
  function setSelecting(on) {
    const first = on && !selecting;
    selecting = on;
    if (!on) { sel.clear(); lastPicked = -1; }
    box.classList.toggle('selecting', on);
    box.querySelector('.sa-selbtn span').textContent = on ? ' Done' : ' Select';
    syncTiles();
    if (first && !sessionStorage.getItem('mb_sel_tip')) {
      try { sessionStorage.setItem('mb_sel_tip', '1'); } catch {}
      toast(matchMedia('(pointer: coarse)').matches ? 'Tap photos to select them, or a day\'s ✓ to select the whole day.' : 'Click photos to select. Shift-click selects a range; a day\'s ✓ selects the whole day.');
    }
  }
  function toggle(m, fig, i) {
    if (sel.has(m.id)) sel.delete(m.id); else sel.add(m.id);
    fig.classList.toggle('sel', sel.has(m.id));
    if (i !== undefined) lastPicked = i;
    syncTiles();
  }
  // Shift-click: select everything between the last picked photo and this one.
  function pickRange(i) {
    const from = lastPicked < 0 ? i : lastPicked;
    const [a, b] = from < i ? [from, i] : [i, from];
    visible.slice(a, b + 1).forEach((m) => sel.add(m.id));
    lastPicked = i;
    syncTiles();
  }
  function selectAll() {
    const ids = visible.map((m) => m.id);
    const all = ids.length && ids.every((id) => sel.has(id));
    ids.forEach((id) => (all ? sel.delete(id) : sel.add(id)));
    syncTiles();
  }
  // Ticks on tiles and day headers follow the selection.
  function syncTiles() {
    box.querySelectorAll('.sa-tile').forEach((f) => f.classList.toggle('sel', sel.has(f.dataset.id)));
    box.querySelectorAll('.sa-day').forEach((d) => {
      const ids = d.dataset.ids.split(' ');
      d.classList.toggle('all-sel', ids.every((id) => sel.has(id)));
    });
    paintBar();
  }
  function paintBar() {
    const bar = box.querySelector('.sa-bar');
    bar.classList.toggle('hidden', !selecting);
    const chosen = mems().filter((m) => sel.has(m.id));
    const removable = chosen.filter(canRemove);
    bar.querySelector('.sa-n').textContent = chosen.length ? `${chosen.length} selected` : 'Select photos';
    const allOn = visible.length && visible.every((m) => sel.has(m.id));
    const narrow = window.innerWidth < 600;
    bar.querySelector('.sa-all').textContent = allOn ? 'Clear' : narrow ? 'All' : `Select all (${visible.length})`;
    bar.querySelector('.sa-dl').disabled = !chosen.length;
    const del = bar.querySelector('.sa-del');
    del.classList.toggle('hidden', !owner() && !mems().some((m) => m.mine));
    del.disabled = !removable.length;
    del.textContent = !removable.length ? '🗑 Delete'
      : removable.length < chosen.length ? `🗑 Delete ${removable.length} of yours` : `🗑 Delete ${removable.length}`;
  }

  async function downloadSelected() {
    const chosen = mems().filter((m) => sel.has(m.id));
    if (!chosen.length) return;
    if (chosen.length > 1) toast(`Downloading ${chosen.length}… your browser may ask to allow several downloads.`);
    for (const m of chosen) {
      const a = el('a', { href: `/download/${m.id}`, download: '' });
      document.body.append(a); a.click(); a.remove();
      await new Promise((r) => setTimeout(r, 700));
    }
    setSelecting(false);
    paint();
  }

  // Delete: the photos disappear at once, with an Undo button for a few
  // seconds; only then are they really deleted (for everyone, for good).
  const UNDO_SECONDS = 7;
  function removeSelected() {
    const chosen = mems().filter((m) => sel.has(m.id) && canRemove(m));
    if (!chosen.length) return;
    if (pending) commitRemoval(); // finish an earlier one first
    pending = { ids: new Set(chosen.map((m) => m.id)), timer: setTimeout(commitRemoval, UNDO_SECONDS * 1000) };
    setSelecting(false);
    paint();
    if (typeof render === 'function') render({ ...bookData, memories: mems() });
    toast(`Deleted ${plural(chosen.length, 'photo or video', 'photos and videos')}`, { label: 'Undo', fn: undoRemoval }, UNDO_SECONDS * 1000);
  }
  function undoRemoval() {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending = null;
    paint();
    if (typeof render === 'function') render(bookData);
    toast('Restored ✓');
  }
  async function commitRemoval(beacon) {
    if (!pending) return;
    const ids = [...pending.ids];
    clearTimeout(pending.timer);
    if (beacon) { // the page is closing: send it on its way
      navigator.sendBeacon('/api/memories/remove', new Blob([JSON.stringify({ ids })], { type: 'application/json' }));
      pending = null;
      return;
    }
    try {
      const r = await api('/api/memories/remove', { method: 'POST', body: { ids } });
      if (r.denied) toast(`${r.denied} couldn't be deleted (only who added them, or the owner, can).`);
    } catch (err) {
      toast(`Couldn't delete: ${err.message}`);
    }
    pending = null;
    await refreshBook();
  }
  window.addEventListener('pagehide', () => commitRemoval(true));

  // ---------- Adding and inviting ----------
  // Uses the Studio uploader (shrinks big photos, retries, shows progress).
  function add(files, newAlbum) {
    openStudio('album');
    setTimeout(() => {
      const ch = $('mem-chapter');
      const event = !newAlbum && albumF && albumF !== 'More memories' ? albumF : '';
      if (newAlbum) { ch.value = ''; ch.placeholder = 'Name the new album'; ch.focus(); }
      else if (event) ch.value = event;
      const intro = document.querySelector('.studio-intro');
      if (event && intro) {
        intro.replaceChildren('Add your photos & videos from ', el('b', {}, event), ' 💛 They go into the ', el('b', {}, event), ' album for everyone to see.');
        intro.classList.add('event');
      }
      if (files && files.length) pickFiles(files);
    }, 60);
  }

  // Link straight to adding photos (to one event's album when there is one).
  // view: /album or /album/Haldi    add: /upload or /upload/Haldi
  const linkFor = (kind, event) => `${location.origin}/${kind === 'view' ? 'album' : 'upload'}${event ? `/${encodeURIComponent(event)}` : ''}`;

  // Invite asks which link to share: one to look at the photos, or one that
  // opens straight to adding photos.
  function invite() {
    const old = box.querySelector('.sa-share');
    if (old) { old.remove(); return; }
    const event = albumF && albumF !== 'More memories' ? albumF : '';
    const where = event ? `the ${event} album` : 'the album';
    const menu = el('div', { class: 'sa-share', role: 'menu' },
      el('div', { class: 'sa-share-h' }, `Share ${where}`,
        el('button', { type: 'button', class: 'sa-x', 'aria-label': 'Close', onclick: () => menu.remove() }, '✕')),
      el('button', { type: 'button', class: 'sa-share-o', role: 'menuitem', onclick: () => { menu.remove(); shareLink('view', event); } },
        el('b', {}, '👀 Link to see the photos'), el('span', { class: 'muted small' }, linkFor('view', event).replace(/^https?:\/\//, ''))),
      el('button', { type: 'button', class: 'sa-share-o', role: 'menuitem', onclick: () => { menu.remove(); shareLink('add', event); } },
        el('b', {}, '📸 Link to add photos'), el('span', { class: 'muted small' }, linkFor('add', event).replace(/^https?:\/\//, ''))));
    box.append(menu);
    setTimeout(() => document.addEventListener('pointerdown', function off(e) {
      if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener('pointerdown', off); }
    }), 0);
  }

  async function shareLink(kind, event) {
    const url = linkFor(kind, event);
    const bride = firstName(bookData.settings.brideName) || 'her';
    const text = kind === 'view'
      ? (event ? `📸 See the photos & videos from ${event} 💛` : `📸 See all the photos & videos with ${bride} 💛`)
      : (event ? `📸 Add your photos & videos from ${event} to ${bride}'s memory book 💛` : `📸 Add your photos & videos with ${bride} to our shared album 💛`);
    if (navigator.share) {
      try { await navigator.share({ title: 'Shared album', text, url }); return; } catch (err) { if (err.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Link copied! Paste it in WhatsApp or anywhere 💛'); }
    catch { prompt('Copy this link and share it:', url); }
  }

  function toast(msg, action, ms = 3500) {
    const t = box.querySelector('.sa-toast');
    t.querySelector('.sa-toast-t').textContent = msg;
    const b = t.querySelector('.sa-toast-b');
    b.classList.toggle('hidden', !action);
    if (action) { b.textContent = action.label; b.onclick = () => { t.classList.remove('on'); action.fn(); }; }
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), ms);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    if (document.querySelector('.lightbox:not(.hidden), .studio.open')) return;
    if (selecting) setSelecting(false); else close();
  });

  return { open, close, add, refresh: () => isOpen() && paint(), isOpen };
})();
