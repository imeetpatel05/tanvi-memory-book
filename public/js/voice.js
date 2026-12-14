// Voice note picker: record in the browser OR upload an audio file.
// Usage: const voice = createVoicePicker(document.getElementById('voice'));
//        voice.get() -> { blob, filename } | null ; voice.reset()
function createVoicePicker(root, { maxSeconds = 120 } = {}) {
  const canRecord = !!(navigator.mediaDevices && window.MediaRecorder);
  let recorder = null, timer = null, seconds = 0, current = null, previewUrl = null;

  const status = el('span', { class: 'muted small' });
  const recordBtn = el('button', { type: 'button', class: 'btn ghost small' }, '🎙️ Record');
  const fileInput = el('input', { type: 'file', accept: 'audio/*,.opus,.ogg,.m4a,.mp3', class: 'hidden' });
  const uploadBtn = el('button', { type: 'button', class: 'btn ghost small', onclick: () => fileInput.click() }, '📁 Upload audio');
  const removeBtn = el('button', { type: 'button', class: 'btn danger small hidden', onclick: reset }, 'Remove');
  const player = el('audio', { controls: true, class: 'hidden' });

  if (!canRecord) recordBtn.classList.add('hidden');
  root.append(el('div', { class: 'row' }, recordBtn, uploadBtn, removeBtn, status), player, fileInput);

  recordBtn.addEventListener('click', () => (recorder && recorder.state === 'recording' ? stop() : start()));

  async function start() {
    reset();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      status.textContent = 'Microphone not available. You can upload an audio file instead.';
      return;
    }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
      .find((t) => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      clearInterval(timer);
      const mime = (recorder.mimeType || 'audio/webm').split(';')[0];
      const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      setCurrent(new Blob(chunks, { type: mime }), `voice-note.${ext}`);
      recordBtn.textContent = '🎙️ Record again';
    };
    recorder.start();
    seconds = 0;
    recordBtn.textContent = '⏹ Stop';
    status.replaceChildren(el('span', { class: 'rec-dot' }), ' Recording… 0:00');
    timer = setInterval(() => {
      seconds++;
      status.replaceChildren(el('span', { class: 'rec-dot' }),
        ` Recording… ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
      if (seconds >= maxSeconds) stop();
    }, 1000);
  }

  function stop() {
    if (recorder && recorder.state === 'recording') recorder.stop();
  }

  fileInput.addEventListener('change', () => {
    const f = fileInput.files[0];
    fileInput.value = '';
    if (!f) return;
    if (f.size > 15 * 1024 * 1024) { status.textContent = 'That audio file is over 15 MB.'; return; }
    reset();
    setCurrent(f, f.name);
  });

  function setCurrent(blob, filename) {
    current = { blob, filename };
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(blob);
    player.src = previewUrl;
    player.classList.remove('hidden');
    removeBtn.classList.remove('hidden');
    status.textContent = 'Voice note added ✓';
  }

  function reset() {
    stop();
    clearInterval(timer);
    current = null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    player.removeAttribute('src');
    player.classList.add('hidden');
    removeBtn.classList.add('hidden');
    status.textContent = '';
    recordBtn.textContent = '🎙️ Record';
  }

  return { get: () => current, reset };
}

// Photo picker with previews. picker.get() -> File[] ; picker.reset()
function createPhotoPicker(input, previewBox, { max = 5, maxMB = 15, onError = () => {} } = {}) {
  let files = [];
  input.addEventListener('change', () => {
    for (const f of input.files) {
      if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { onError(`"${f.name}" isn't a JPG, PNG, WebP or GIF.`); continue; }
      if (f.size > maxMB * 1024 * 1024) { onError(`"${f.name}" is over ${maxMB} MB.`); continue; }
      if (files.length >= max) { onError(`You can add up to ${max} photos.`); break; }
      files.push(f);
    }
    input.value = '';
    render();
  });
  function render() {
    previewBox.replaceChildren(...files.map((f, i) => {
      const url = URL.createObjectURL(f);
      return el('div', { class: 'thumb' },
        el('img', { src: url, alt: '', onload: () => URL.revokeObjectURL(url) }),
        el('button', { type: 'button', title: 'Remove', onclick: () => { files.splice(i, 1); render(); } }, '×'));
    }));
  }
  return { get: () => files.slice(), reset: () => { files = []; render(); } };
}
