// Studio → People: faces found in photos (inside this browser) and grouped into people.
// People come first; the scan and settings sit at the bottom.
// "Select" several people to say they're the same person; open a person to name
// them, merge look-alikes, move wrong faces out, and swipe through all their photos.
(() => {
  const RELATIONS = ['Brother', 'Sister', 'Mom', 'Dad', 'Groom', 'Cousin', 'Best friend', 'Friend', 'Nani', 'Nana', 'Dadi', 'Dada', 'Mama', 'Mami', 'Masi', 'Kaka', 'Kaki', 'Fai', 'Uncle', 'Aunty', 'Colleague'];
  const MAX_SIDE = 1400;      // photos are scaled down to this before detection (faster, same accuracy)
  const MIN_FACE_PX = 36;     // ignore tiny background faces: too small to recognise reliably
  let view = { people: [], faces: [], scanned: [] };
  let editing = null;         // id of the person open in the editor
  let showSingles = false;
  let selecting = false;      // choosing several people
  let faceSelecting = false;  // choosing several faces of the open person
  const chosen = new Set();   // chosen people or faces
  let similar = [];           // look-alike groups for the open person
  const simChosen = new Set();
  let scanning = null;        // { stop: false }
  let modelsReady = null;

  const msg = $('people-msg');
  const allPhotos = () => [...new Set([
    ...memories.filter((m) => m.type === 'image').map((m) => m.file),
    ...wishes.flatMap((w) => w.photos),
  ])];
  const facesOf = (pid) => view.faces.filter((f) => f.personId === pid);
  const coverOf = (p) => (view.faces.find((f) => f.id === p.coverFaceId) || facesOf(p.id)[0] || {}).crop;
  const person = (id) => view.people.find((p) => p.id === id);
  const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

  async function load() {
    view = await api('/api/admin/people');
    render();
  }
  // After any change: redraw here and in the book.
  function apply(v) {
    view = v;
    render();
    refreshBook();
  }

  // ---------- Face detection ----------
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = el('script', { src });
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load the face recognition library.'));
      document.head.append(s);
    });
  }
  function ensureModels() {
    if (!modelsReady) {
      modelsReady = (async () => {
        if (!window.faceapi) await loadScript('/vendor/face-api/face-api.js');
        const uri = '/vendor/face-api/model';
        await faceapi.tf.ready();
        await Promise.all([
          faceapi.nets.ssdMobilenetv1.loadFromUri(uri),
          faceapi.nets.faceLandmark68Net.loadFromUri(uri),
          faceapi.nets.faceRecognitionNet.loadFromUri(uri),
        ]);
      })().catch((err) => { modelsReady = null; throw err; });
    }
    return modelsReady;
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not open photo'));
      img.crossOrigin = 'anonymous'; // photos may come from Cloudinary; needed to read their pixels
      img.src = src;
    });
  }

  const detect = (canvas) => faceapi
    .detectAllFaces(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.6 }))
    .withFaceLandmarks()
    .withFaceDescriptors();

  function rotate(canvas, dir) { // dir 1 = 90° clockwise, -1 = 90° anticlockwise
    const c = el('canvas', { width: canvas.height, height: canvas.width });
    const x = c.getContext('2d');
    x.translate(c.width / 2, c.height / 2);
    x.rotate((dir * Math.PI) / 2);
    x.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
    return c;
  }
  // Map a box found in a rotated copy back onto the original photo.
  function unrotate(b, dir, W, H) {
    if (dir === 1) return { x: b.y, y: H - (b.x + b.width), width: b.height, height: b.width };
    return { x: W - (b.y + b.height), y: b.x, width: b.height, height: b.width };
  }
  function overlap(a, b) {
    const ix = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
    const iy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
    const inter = ix * iy;
    return inter / (a.width * a.height + b.width * b.height - inter);
  }

  async function scanPhoto(file) {
    const img = await loadImage(`/uploads/${file}`);
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const W = Math.round(img.naturalWidth * k), H = Math.round(img.naturalHeight * k);
    const canvas = el('canvas', { width: W, height: H });
    canvas.getContext('2d').drawImage(img, 0, 0, W, H);

    // Look upright first, then turned both ways to catch sideways faces (selfies, lying down).
    const hits = [];
    for (const dir of [0, 1, -1]) {
      const c = dir ? rotate(canvas, dir) : canvas;
      for (const d of await detect(c)) {
        const b = d.detection.box;
        if (b.width < MIN_FACE_PX || b.height < MIN_FACE_PX) continue;
        if ((b.width * b.height) / (c.width * c.height) > 0.45) continue; // a "face" filling the photo is a false hit
        const box = dir ? unrotate(b, dir, W, H) : { x: b.x, y: b.y, width: b.width, height: b.height };
        if (hits.some((h) => overlap(h.box, box) > 0.3)) continue;      // already found it
        hits.push({ box, src: c, srcBox: b, descriptor: d.descriptor });
      }
    }

    const fd = new FormData();
    const faces = [];
    for (const h of hits) {
      // Square crop (upright, from the copy it was found in) for the round avatar.
      const { src, srcBox: b } = h;
      const side = Math.min(Math.max(b.width, b.height) * 1.7, src.width, src.height);
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
      const sx = Math.max(0, Math.min(src.width - side, cx - side / 2)), sy = Math.max(0, Math.min(src.height - side, cy - side / 2));
      const crop = el('canvas', { width: 200, height: 200 });
      crop.getContext('2d').drawImage(src, sx, sy, side, side, 0, 0, 200, 200);
      const blob = await new Promise((r) => crop.toBlob(r, 'image/jpeg', 0.85));
      fd.append('faces', blob, 'face.jpg');
      faces.push({
        box: [h.box.x / W, h.box.y / H, h.box.width / W, h.box.height / H].map((n) => Math.min(1, Math.max(0, +n.toFixed(4)))),
        descriptor: Array.from(h.descriptor),
      });
    }
    fd.append('meta', JSON.stringify({ file, faces }));
    view = await upload('/api/admin/faces', fd);
    return faces.length;
  }

  $('scan-btn').addEventListener('click', async () => {
    if (scanning) return;
    const todo = allPhotos().filter((f) => !view.scanned.includes(f));
    if (!todo.length) return showMsg(msg, 'Every photo has already been scanned. New photos you add can be scanned any time.', 'ok');
    scanning = { stop: false };
    $('scan-btn').disabled = true;
    $('scan-status').classList.remove('hidden');
    showMsg(msg, '');
    $('scan-text').textContent = 'Getting face recognition ready (first time takes a moment)…';
    $('scan-bar').style.width = '0';
    let found = 0, failed = 0, done = 0;
    try {
      await ensureModels();
      for (const file of todo) {
        if (scanning.stop) break;
        $('scan-text').textContent = `Scanning photo ${done + 1} of ${todo.length} · ${found} face${found === 1 ? '' : 's'} found`;
        try { found += await scanPhoto(file); } catch (err) { failed++; console.warn(file, err); }
        done++;
        $('scan-bar').style.width = `${Math.round((done / todo.length) * 100)}%`;
        if (done % 4 === 0) render();
      }
      showMsg(msg, `Scanned ${done} photo${done === 1 ? '' : 's'} and found ${found} face${found === 1 ? '' : 's'}.${failed ? ` ${failed} couldn't be read.` : ''} Now tap the faces to name them.`, 'ok');
    } catch (err) {
      showMsg(msg, err.message);
    } finally {
      scanning = null;
      $('scan-btn').disabled = false;
      $('scan-status').classList.add('hidden');
      render();
      refreshBook();
    }
  });
  $('scan-stop').addEventListener('click', () => scanning && (scanning.stop = true));
  window.addEventListener('beforeunload', (e) => { if (scanning) { e.preventDefault(); e.returnValue = ''; } });


  // ---------- People grid ----------
  function personCard(p) {
    const on = chosen.has(p.id);
    return el('button', {
      type: 'button', class: `person-card${on ? ' chosen' : ''}${p.hidden ? ' is-hidden' : ''}${selecting ? ' selectable' : ''}`,
      onclick: () => (selecting ? toggleChosen(p.id) : openEditor(p.id)),
    },
    el('span', { class: 'avatar', style: `background-image:url("/uploads/${coverOf(p)}")` }, selecting ? el('span', { class: 'check' }, on ? '✓' : '') : null),
    el('span', { class: `pc-name${p.name ? '' : ' unnamed'}` }, p.name || 'Who is this?'),
    el('span', { class: 'pc-meta' }, [p.relation, many(p.photoCount, 'photo')].filter(Boolean).join(' · ')),
    p.isBride ? el('span', { class: 'tag' }, 'The bride') : null,
    p.hidden ? el('span', { class: 'tag' }, 'Hidden') : null);
  }

  function toggleChosen(id) {
    chosen.has(id) ? chosen.delete(id) : chosen.add(id);
    render();
  }

  function render() {
    const total = allPhotos().length;
    const scannedN = view.scanned.filter((f) => allPhotos().includes(f)).length;
    $('scan-summary').textContent = total ? `${scannedN} of ${total} photos scanned` : 'Add some photos first.';
    if (!view.people.length) $('people-settings').open = true;

    if (editing && !person(editing)) editing = null;
    $('people-main').classList.toggle('hidden', !!editing);
    $('person-editor').classList.toggle('hidden', !editing);
    if (editing) renderEditor();
    else renderGrid();
    renderSelectBar();
  }

  function renderGrid() {
    const byCount = (a, b) => b.photoCount - a.photoCount;
    const named = view.people.filter((p) => p.name || p.isBride).sort((a, b) => (b.isBride - a.isBride) || byCount(a, b));
    const unnamed = view.people.filter((p) => !p.name && !p.isBride).sort(byCount);
    const often = unnamed.filter((p) => p.photoCount > 1), once = unnamed.filter((p) => p.photoCount <= 1);
    $('people-count').textContent = view.people.length ? `${many(named.length, 'person', 'people')} named · ${unnamed.length} to name` : '';
    $('people-select').classList.toggle('hidden', view.people.length < 2);
    $('people-select').textContent = selecting ? 'Done' : 'Select';

    $('people-named').replaceChildren(...(named.length ? [
      el('h3', { class: 'people-h' }, 'Named'),
      el('div', { class: 'people-grid' }, named.map(personCard)),
    ] : []));
    $('people-unnamed').replaceChildren(...(unnamed.length ? [
      el('h3', { class: 'people-h' }, 'Who is this?'),
      el('div', { class: 'people-grid' }, (showSingles ? often.concat(once) : often).map(personCard)),
      once.length ? el('button', { type: 'button', class: 'btn ghost small', style: 'margin-top:10px', onclick: () => { showSingles = !showSingles; render(); } },
        showSingles ? 'Hide people seen in only one photo' : `Show ${many(once.length, 'more person', 'more people')} seen in only one photo`) : null,
    ].filter(Boolean) : []));
    if (!view.people.length && !scanning) {
      $('people-named').replaceChildren(el('div', { class: 'card empty' },
        el('div', { style: 'font-size:34px' }, '👨‍👩‍👧'), 'No people yet. Open "Face scan & settings" below and press Scan.'));
    }
  }

  $('people-select').addEventListener('click', () => {
    selecting = !selecting;
    chosen.clear();
    render();
  });

  // ---------- Bottom action bar for selections ----------
  function renderSelectBar() {
    const bar = $('select-bar');
    const actions = [];
    let text = '';
    if (!editing && selecting) {
      text = chosen.size ? `${chosen.size} selected` : 'Tap the people who are the same person';
      if (chosen.size >= 2) actions.push(el('button', { type: 'button', class: 'btn small', onclick: mergeChosen }, '🤝 Same person'));
      if (chosen.size) actions.push(el('button', { type: 'button', class: 'btn ghost small', onclick: hideChosen }, 'Hide'));
      actions.push(el('button', { type: 'button', class: 'btn ghost small', onclick: () => { selecting = false; chosen.clear(); render(); } }, 'Cancel'));
    } else if (editing && faceSelecting) {
      const p = person(editing);
      text = chosen.size ? many(chosen.size, 'face') + ' selected' : 'Tap the faces that are not ' + (p.name || 'this person');
      if (chosen.size) {
        actions.push(el('button', { type: 'button', class: 'btn small', onclick: () => moveFaces(null) }, `Not ${p.name || 'them'}`));
        const others = view.people.filter((x) => x.id !== p.id && x.name);
        if (others.length) {
          const sel = el('select', { class: 'move-select', onchange: () => sel.value && moveFaces(sel.value) },
            el('option', { value: '' }, 'Move to…'), others.map((o) => el('option', { value: o.id }, o.name)));
          actions.push(sel);
        }
      }
      actions.push(el('button', { type: 'button', class: 'btn ghost small', onclick: () => { faceSelecting = false; chosen.clear(); render(); } }, 'Cancel'));
    }
    bar.classList.toggle('hidden', !actions.length);
    $('select-count').textContent = text;
    $('select-actions').replaceChildren(...actions);
  }

  async function mergeChosen() {
    try {
      const v = await api('/api/admin/people/merge', { method: 'POST', body: { ids: [...chosen] } });
      const n = chosen.size;
      selecting = false;
      chosen.clear();
      apply(v);
      showMsg(msg, `Merged ${n} groups into one person ✓`, 'ok');
    } catch (err) { showMsg(msg, err.message); }
  }

  async function hideChosen() {
    try {
      let v = view;
      for (const id of chosen) v = await api(`/api/admin/people/${id}`, { method: 'PATCH', body: { hidden: true } });
      selecting = false;
      chosen.clear();
      apply(v);
    } catch (err) { showMsg(msg, err.message); }
  }

  async function moveFaces(personId) {
    try {
      const v = await api('/api/admin/faces/move', { method: 'POST', body: { ids: [...chosen], personId } });
      faceSelecting = false;
      chosen.clear();
      apply(v);
    } catch (err) { showMsg(msg, err.message); }
  }

  // ---------- One person ----------
  async function openEditor(id) {
    editing = id;
    selecting = false;
    faceSelecting = false;
    chosen.clear();
    similar = [];
    simChosen.clear();
    render();
    $('studio').querySelector('.studio-body').scrollTop = 0;
    try { similar = await api(`/api/admin/people/${id}/similar`); if (editing === id) render(); } catch {}
  }
  function closeEditor() {
    editing = null;
    faceSelecting = false;
    chosen.clear();
    render();
  }

  // Swipe through every photo this person is in, with their face highlighted.
  function viewPhotos(p, startFace) {
    const faces = facesOf(p.id);
    const items = faces.map((f) => ({ src: `/uploads/${f.file}`, box: f.box, caption: p.name || '' }));
    openLightbox(items, Math.max(0, faces.indexOf(startFace)));
  }

  function renderEditor() {
    const box = $('person-editor');
    const p = person(editing);
    const faces = facesOf(p.id);
    const nameIn = el('input', { type: 'text', maxlength: 60, value: p.name, placeholder: 'e.g. Meet' });
    const relIn = el('input', { type: 'text', maxlength: 60, value: p.relation, placeholder: 'e.g. Brother', list: 'relation-list' });
    const bride = el('input', { type: 'checkbox' }); bride.checked = p.isBride;
    const hidden = el('input', { type: 'checkbox' }); hidden.checked = p.hidden;
    const save = () => savePerson(p, { name: nameIn.value, relation: relIn.value, isBride: bride.checked, hidden: hidden.checked });
    nameIn.addEventListener('keydown', (e) => e.key === 'Enter' && save());
    relIn.addEventListener('keydown', (e) => e.key === 'Enter' && save());
    const looks = similar.map(person).filter(Boolean);

    box.replaceChildren(
      el('button', { type: 'button', class: 'btn ghost small', onclick: closeEditor }, '← All people'),
      el('div', { class: 'editor-head' },
        el('span', { class: 'avatar big', style: `background-image:url("/uploads/${coverOf(p)}")` }),
        el('div', {}, el('h3', {}, p.name || 'Who is this?'), el('div', { class: 'muted small' }, many(p.photoCount, 'photo'))),
        el('button', { type: 'button', class: 'btn small', style: 'margin-left:auto', onclick: () => viewPhotos(p, faces[0]) }, '▶ View photos')),
      el('datalist', { id: 'relation-list' }, RELATIONS.map((r) => el('option', { value: r }))),
      el('div', { class: 'editor-fields' },
        el('div', {}, el('label', {}, 'Name'), nameIn),
        el('div', {}, el('label', {}, 'Relation'), relIn)),
      el('label', { class: 'check' }, bride, ' This is the bride'),
      el('label', { class: 'check' }, hidden, ' Hide from the book'),
      el('button', { type: 'button', class: 'btn full', onclick: save }, 'Save'),

      looks.length ? el('div', { class: 'similar' },
        el('h4', { class: 'people-h' }, 'Same person?'),
        el('p', { class: 'muted small' }, 'These look alike. Tap the ones that are also ' + (p.name || 'this person') + '.'),
        el('div', { class: 'similar-row' }, looks.map((o) => el('button', {
          type: 'button', class: `sim${simChosen.has(o.id) ? ' chosen' : ''}`,
          onclick: () => { simChosen.has(o.id) ? simChosen.delete(o.id) : simChosen.add(o.id); render(); },
        }, el('span', { class: 'avatar' }, el('span', { class: 'check' }, simChosen.has(o.id) ? '✓' : '')),
        el('span', { class: 'pc-meta' }, o.name || many(o.photoCount, 'photo'))))),
        simChosen.size ? el('button', { type: 'button', class: 'btn small', style: 'margin-top:10px', onclick: () => mergeSimilar(p) },
          `🤝 Merge ${simChosen.size} into ${p.name || 'this person'}`) : null) : null,

      el('div', { class: 'row', style: 'justify-content:space-between; margin-top:22px' },
        el('h4', { class: 'people-h', style: 'margin:0' }, 'Photos'),
        faces.length > 1 ? el('button', { type: 'button', class: 'btn ghost small', onclick: () => { faceSelecting = !faceSelecting; chosen.clear(); render(); } },
          faceSelecting ? 'Done' : 'Select faces') : null),
      el('p', { class: 'muted small' }, faceSelecting ? 'Tap the faces that don’t belong.' : 'Tap a photo to swipe through them all. ★ sets the cover picture.'),
      el('div', { class: 'face-grid' }, faces.map((f) => el('div', {
        class: `face-tile${f.id === p.coverFaceId ? ' cover' : ''}${chosen.has(f.id) ? ' chosen' : ''}`,
        onclick: () => (faceSelecting ? toggleChosen(f.id) : viewPhotos(p, f)),
      },
      el('img', { src: `/uploads/${f.crop}`, alt: '', loading: 'lazy' }),
      faceSelecting ? el('span', { class: 'check' }, chosen.has(f.id) ? '✓' : '')
        : el('button', { type: 'button', class: 'star', title: 'Use as cover', onclick: (e) => { e.stopPropagation(); savePerson(p, { coverFaceId: f.id }); } }, '★')))));

    // Look-alike avatars load after the list renders.
    box.querySelectorAll('.sim .avatar').forEach((a, k) => (a.style.backgroundImage = `url("/uploads/${coverOf(looks[k])}")`));
  }

  async function savePerson(p, body) {
    try {
      apply(await api(`/api/admin/people/${p.id}`, { method: 'PATCH', body }));
      if ('name' in body) showMsg(msg, `Saved ${body.name || 'person'} ✓`, 'ok');
    } catch (err) { showMsg(msg, err.message); }
  }

  async function mergeSimilar(p) {
    try {
      const v = await api('/api/admin/people/merge', { method: 'POST', body: { ids: [p.id, ...simChosen], into: p.id } });
      simChosen.clear();
      similar = similar.filter((id) => v.people.some((x) => x.id === id));
      apply(v);
      showMsg(msg, 'Merged ✓', 'ok');
      similar = await api(`/api/admin/people/${p.id}/similar`).catch(() => []);
      render();
    } catch (err) { showMsg(msg, err.message); }
  }

  $('people-reset').addEventListener('click', async (e) => {
    e.preventDefault();
    if (!confirm('Forget every face and name and start again? Your photos are not deleted.')) return;
    try { editing = null; apply(await api('/api/admin/people', { method: 'DELETE' })); }
    catch (err) { showMsg(msg, err.message); }
  });

  // Load whenever the People tab is shown.
  document.addEventListener('studio-tab', (e) => {
    if (e.detail === 'people') load().catch((err) => showMsg(msg, err.message));
  });
})();
