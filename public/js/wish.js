// "Leave a wish" sheet, opened from the book (hero, dock, wishes section or the /#wish link).
(() => {
  const sheet = $('wish-sheet'), form = $('wish-form'), thanks = $('wish-thanks');
  const msgBox = $('w-msg'), submitBtn = $('w-submit'), progress = $('w-progress');
  const bar = progress.firstElementChild;
  let lastId = null;

  const photos = createPhotoPicker($('w-photos'), $('w-previews'), { max: 5, onError: (t) => showMsg(msgBox, t) });
  const voice = createVoicePicker($('w-voice'));

  window.openWish = function openWish() {
    const bride = firstName(bookData?.settings?.brideName);
    $('wish-title').textContent = bride ? `Leave a wish for ${bride}` : 'Leave a wish';
    $('w-message').placeholder = bride ? `Dear ${bride}…` : 'Dear…';
    if (sheet.classList.contains('hidden')) pushOverlay(hideWish);
    sheet.classList.remove('hidden');
    requestAnimationFrame(() => sheet.classList.add('open'));
    document.body.classList.add('no-scroll');
    setTimeout(() => $('w-name').focus({ preventScroll: true }), 350);
  };

  function closeWish() {
    if (!sheet.classList.contains('hidden')) closeOverlay(hideWish);
  }
  function hideWish() {
    sheet.classList.remove('open');
    setTimeout(() => sheet.classList.add('hidden'), 300);
    document.body.classList.remove('no-scroll');
    if (location.hash === '#wish') history.replaceState(null, '', location.pathname);
  }

  $('wish-close').addEventListener('click', () => closeWish());
  sheet.addEventListener('click', (e) => e.target === sheet && closeWish());
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !sheet.classList.contains('hidden') && closeWish());
  ['hero-wish', 'dock-wish', 'wishes-wish'].forEach((id) => $(id).addEventListener('click', () => openWish()));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showMsg(msgBox, '');
    const name = $('w-name').value.trim();
    const message = $('w-message').value.trim();
    const v = voice.get();
    const pics = photos.get();
    if (!name) return showMsg(msgBox, 'Please add your name.');
    if (!message && !pics.length && !v) return showMsg(msgBox, 'Add a message, a photo or a voice note.');

    const fd = new FormData();
    fd.append('name', name);
    fd.append('relation', $('w-relation').value.trim());
    fd.append('message', message);
    const maxMB = bookData?.limits?.photoMB || 15;
    for (const f of pics) fd.append('photos', await shrinkPhoto(f, Math.min(15, maxMB)));
    if (v) fd.append('voice', v.blob, v.filename);

    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending…';
    progress.classList.remove('hidden');
    bar.style.width = '0';
    try {
      const res = await upload('/api/wishes', fd, (p) => (bar.style.width = `${Math.round(p * 100)}%`));
      lastId = res.id;
      form.classList.add('hidden');
      thanks.classList.remove('hidden');
      petals(18);
      refreshBook();
    } catch (err) {
      showMsg(msgBox, err.message);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send my wish 💌';
      progress.classList.add('hidden');
    }
  });

  function resetForm() {
    form.reset();
    photos.reset();
    voice.reset();
    showMsg(msgBox, '');
    thanks.classList.add('hidden');
    form.classList.remove('hidden');
  }
  $('wish-again').addEventListener('click', resetForm);
  $('wish-see').addEventListener('click', async () => {
    closeWish();
    await refreshBook();
    resetForm();
    const card = lastId && $(`wish-${lastId}`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('in', 'glow');
      setTimeout(() => card.classList.remove('glow'), 2600);
    }
  });
})();
