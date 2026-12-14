// Small helpers shared by every page.
const $ = (id) => document.getElementById(id);

// el('div', { class: 'card' }, 'text', childNode) — builds DOM safely (no innerHTML with user text).
// A smaller copy of an uploaded photo for thumbnails and grids. Online (Cloudinary)
// the server sends a resized version; on this computer it's the original.
const thumb = (src, w = 480) => (/^\/uploads\/[\w-]+\/[\w.-]+\.(jpe?g|png|webp|gif)$/i.test(src) ? `${src}?w=${w}` : src);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  // "loading" must be set before "src", or the browser starts downloading at once
  // (that made the book fetch every photo, 100+ MB, as soon as it opened).
  if (attrs.loading) node.setAttribute('loading', attrs.loading);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'loading') continue;
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

// Upload FormData with a progress callback (fetch can't report upload progress).
// Pass onXhr to get hold of the request (e.g. to cancel it with xhr.abort()).
function upload(url, formData, onProgress, onXhr) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    if (onXhr) onXhr(xhr);
    xhr.open('POST', url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch {}
      xhr.status < 300 ? resolve(data) : reject(new Error(data.error || `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(Object.assign(new Error('Network error. Check your connection and try again.'), { network: true }));
    xhr.onabort = () => reject(Object.assign(new Error('Cancelled.'), { aborted: true }));
    xhr.send(formData);
  });
}

async function api(url, options = {}) {
  const opts = { ...options, headers: { ...(options.headers || {}) } };
  if (opts.body && !(opts.body instanceof FormData)) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
  return isNaN(d) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

function showMsg(box, text, type = 'error') {
  box.textContent = text;
  box.className = `msg ${type}`;
  box.classList.toggle('hidden', !text);
}

const firstName = (full) => String(full || '').trim().split(/\s+/)[0] || '';

// Only load a video's first frame once it scrolls into view (saves bandwidth on big grids).
const lazyVideos = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.src = e.target.dataset.src;
    lazyVideos.unobserve(e.target);
  }
}, { rootMargin: '300px' }) : null;
function lazyVideo(src, attrs = {}) {
  const v = el('video', { muted: true, playsinline: true, preload: 'metadata', ...attrs });
  v.muted = true;
  const url = src + '#t=0.1';
  if (lazyVideos) { v.dataset.src = url; lazyVideos.observe(v); } else v.src = url;
  return v;
}

// Group memories into chapters, keeping the order chapters were first used.
function groupByChapter(items, fallback = 'More memories') {
  const map = new Map();
  for (const m of items) {
    const key = m.chapter || fallback;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(m);
  }
  return [...map].map(([chapter, list]) => ({ chapter, items: list }));
}

// Overlays (photo viewer, wish sheet, studio, stories) and the phone's Back button:
// each open overlay adds a history entry, and Back closes only the top-most one.
const overlayStack = [];
function pushOverlay(hide) {
  overlayStack.push(hide);
  history.pushState({ overlay: overlayStack.length }, '');
}
function closeOverlay(hide) {
  if (overlayStack[overlayStack.length - 1] === hide) return history.back(); // popstate hides it
  const i = overlayStack.indexOf(hide);
  if (i !== -1) overlayStack.splice(i, 1);
  hide();
}
window.addEventListener('popstate', () => {
  const hide = overlayStack.pop();
  if (hide) hide();
});

// Big phone photos are shrunk in the browser before uploading (still sharp: up to 4000 px).
async function shrinkPhoto(file, maxMB) {
  if (file.size <= maxMB * 1024 * 1024 || file.type === 'image/gif') return file;
  const bmp = await createImageBitmap(file);
  let side = Math.min(4000, Math.max(bmp.width, bmp.height)), q = 0.9, blob = null;
  for (let tries = 0; tries < 6; tries++) {
    const k = side / Math.max(bmp.width, bmp.height);
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
    if (blob.size <= maxMB * 1024 * 1024 * 0.95) break;
    side = Math.round(side * 0.8); q = Math.max(0.75, q - 0.05);
  }
  bmp.close?.();
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
}
