// Shared album: everyone's photos and videos in one place, like a shared
// Google Photos album. Anyone with the link can look, add, download, and
// remove what they added themselves (the owner can remove anything).
//  - Photos view: newest first, grouped by the day they were added
//  - Albums view: one folder per chapter ("Haldi", "Goa trip"...)
//  - Filter by who added them, select several to download or remove
//  - Drop files anywhere on it to add them
const Album = (() => {
  let box = null, view = 'photos', albumF = '', byF = '', selecting = false, toastTimer = 0;
  const sel = new Set();
  const NO_NAME = 'Someone';
  const mems = () => (bookData ? bookData.memories : []);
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
        el('span', { class: 'sa-n' }),
        el('button', { type: 'button', class: 'btn small', onclick: downloadSelected }, '⬇ Download'),
        el('button', { type: 'button', class: 'btn ghost small sa-del', onclick: removeSelected }, '🗑 Remove'),
        el('button', { type: 'button', class: 'btn ghost small', onclick: () => setSelecting(false) }, 'Cancel')),
      el('div', { class: 'sa-drop', 'aria-hidden': 'true' }, el('div', {}, '📸', el('b', {}, 'Drop to add to the album'))),
      el('div', { class: 'sa-toast', role: 'status' }));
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
      return el('section', { class: 'sa-day' },
        el('h3', {}, g.label, el('span', { class: 'muted' }, ` · ${who.slice(0, 3).join(', ')}${who.length > 3 ? ` +${who.length - 3}` : ''}`)),
        el('div', { class: 'album g-grid' }, ...g.list.map(([m, i]) => tile(m, i, items))));
    });
  }

  function tile(m, i, items) {
    const fig = el('figure', {
      class: `sa-tile${m.type === 'video' ? ' is-video' : ''}${sel.has(m.id) ? ' sel' : ''}`,
      title: m.by ? `Added by ${m.by}` : '',
      onclick: () => (selecting ? toggle(m, fig) : openLightbox(items, i)),
    },
    m.type === 'video'
      ? [lazyVideo(src(m)), el('span', { class: 'video-badge' }, '▶')]
      : el('img', { src: thumb(src(m)), alt: m.chapter || '', loading: 'lazy' }),
    el('span', { class: 'sa-check', 'aria-hidden': 'true' }, '✓'),
    m.mine ? el('span', { class: 'sa-mine', title: 'You added this' }, 'yours') : null);
    // Long-press (phones) or right-click starts selecting, like Google Photos.
    let pressTimer = 0;
    fig.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') pressTimer = setTimeout(() => { pressTimer = -1; if (!selecting) setSelecting(true); toggle(m, fig); }, 500); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => fig.addEventListener(t, () => { if (pressTimer > 0) clearTimeout(pressTimer); }));
    fig.addEventListener('click', (e) => { if (pressTimer === -1) { e.stopImmediatePropagation(); pressTimer = 0; } }, true);
    fig.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!selecting) setSelecting(true); toggle(m, fig); });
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
    selecting = on;
    if (!on) sel.clear();
    box.classList.toggle('selecting', on);
    box.querySelectorAll('.sa-tile.sel').forEach((f) => !on && f.classList.remove('sel'));
    box.querySelector('.sa-selbtn span').textContent = on ? ' Done' : ' Select';
    paintBar();
  }
  function toggle(m, fig) {
    if (sel.has(m.id)) sel.delete(m.id); else sel.add(m.id);
    fig.classList.toggle('sel', sel.has(m.id));
    paintBar();
  }
  function paintBar() {
    const bar = box.querySelector('.sa-bar');
    bar.classList.toggle('hidden', !selecting);
    const chosen = mems().filter((m) => sel.has(m.id));
    const removable = chosen.filter(canRemove);
    bar.querySelector('.sa-n').textContent = chosen.length ? `${chosen.length} selected` : 'Tap photos to select';
    bar.querySelectorAll('.btn:not(.ghost), .sa-del').forEach((b) => (b.disabled = !chosen.length));
    const del = bar.querySelector('.sa-del');
    del.classList.toggle('hidden', !removable.length && !owner() && !mems().some((m) => m.mine));
    del.disabled = !removable.length;
    del.textContent = removable.length && removable.length < chosen.length ? `🗑 Remove ${removable.length} of yours` : '🗑 Remove';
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

  async function removeSelected() {
    const chosen = mems().filter((m) => sel.has(m.id) && canRemove(m));
    if (!chosen.length) return;
    if (!confirm(`Remove ${plural(chosen.length, 'photo or video', 'photos and videos')} from the album for everyone? This can't be undone.`)) return;
    let failed = 0;
    for (const m of chosen) {
      try { await api(`/api/memories/${m.id}`, { method: 'DELETE' }); } catch { failed++; }
    }
    toast(failed ? `Removed ${chosen.length - failed}, ${failed} couldn't be removed.` : `Removed ${plural(chosen.length, 'item')}.`);
    setSelecting(false);
    await refreshBook();
  }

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
  const linkFor = (event) => `${location.origin}/${event ? `upload/${encodeURIComponent(event)}` : 'album'}`;

  async function invite() {
    const event = albumF && albumF !== 'More memories' ? albumF : '';
    const url = linkFor(event);
    const bride = firstName(bookData.settings.brideName) || 'her';
    const text = event
      ? `📸 Add your photos & videos from ${event} to ${bride}'s memory book 💛`
      : `Add your photos & videos with ${bride} to our shared album 💛`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Shared album', text, url }); return; } catch (err) { if (err.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Link copied! Paste it in WhatsApp or anywhere 💛'); }
    catch { prompt('Copy this link and share it:', url); }
  }

  function toast(msg) {
    const t = box.querySelector('.sa-toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 3500);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    if (document.querySelector('.lightbox:not(.hidden), .studio.open')) return;
    if (selecting) setSelecting(false); else close();
  });

  return { open, close, add, refresh: () => isOpen() && paint(), isOpen };
})();
