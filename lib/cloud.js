// Cloudinary storage, used when CLOUDINARY_URL is set (e.g. on Render, whose free
// disk is wiped on every restart). Photos, videos and voice notes are uploaded to
// Cloudinary under memorybook/<folder>/<name>; the book's data (db.json) is kept
// there too as a private-by-obscurity raw file. Talks to Cloudinary's REST API
// directly, so no extra npm package is needed.
//
// CLOUDINARY_URL looks like:  cloudinary://<api_key>:<api_secret>@<cloud_name>
// (copy it from the Cloudinary dashboard → "API Keys" / "Product environment").
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = 'memorybook';
const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
const AV_EXT = new Set(['mp4', 'mov', 'm4v', 'webm', '3gp', 'mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'mpeg']);

let cfg = null;
if (process.env.CLOUDINARY_URL) {
  try {
    const u = new URL(process.env.CLOUDINARY_URL);
    cfg = { key: decodeURIComponent(u.username), secret: decodeURIComponent(u.password), cloud: u.hostname };
    if (!cfg.key || !cfg.secret || !cfg.cloud) throw new Error('incomplete');
  } catch {
    console.error('CLOUDINARY_URL is not in the form cloudinary://<api_key>:<api_secret>@<cloud_name>');
    process.exit(1);
  }
}

const enabled = !!cfg;
const extOf = (p) => path.extname(p).slice(1).toLowerCase();
// Cloudinary keeps images, videos (and audio) and other files apart.
const kindOf = (rel) => (IMAGE_EXT.has(extOf(rel)) ? 'image' : AV_EXT.has(extOf(rel)) ? 'video' : 'raw');
// "memories/abc.jpg" -> public id "memorybook/memories/abc" (raw files keep their extension)
const publicId = (rel) => `${ROOT}/${kindOf(rel) === 'raw' ? rel : rel.slice(0, -(extOf(rel).length + 1))}`;

function sign(params) {
  const str = Object.keys(params).filter((k) => params[k] !== undefined && params[k] !== '').sort()
    .map((k) => `${k}=${params[k]}`).join('&');
  return crypto.createHash('sha1').update(str + cfg.secret).digest('hex');
}

async function call(kind, action, params, file) {
  const body = Object.fromEntries(Object.entries({ ...params, timestamp: Math.floor(Date.now() / 1000) }).filter(([, v]) => v !== undefined));
  const fd = new FormData();
  for (const [k, v] of Object.entries(body)) fd.append(k, String(v));
  fd.append('signature', sign(body));
  fd.append('api_key', cfg.key);
  if (file) fd.append('file', file.blob, file.name);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloud}/${kind}/${action}`, { method: 'POST', body: fd });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error?.message || `Cloudinary ${action} failed (${res.status})`);
    err.status = res.status === 400 ? 400 : 502;
    throw err;
  }
  return json;
}

// Upload a local file (absolute path) as uploads/<rel>.
async function put(absPath, rel, { overwrite = true } = {}) {
  const blob = await fs.openAsBlob(absPath);
  return call(kindOf(rel), 'upload', { public_id: publicId(rel), overwrite, invalidate: overwrite ? true : undefined }, { blob, name: path.basename(rel) });
}

// Deletes wait in a small queue (4 at a time), so removing hundreds of
// photos at once does not flood Cloudinary.
const removeQueue = [];
let removing = 0;
function remove(rel) {
  return new Promise((resolve) => { removeQueue.push([rel, resolve]); pumpRemoves(); });
}
function pumpRemoves() {
  while (removing < 4 && removeQueue.length) {
    const [rel, resolve] = removeQueue.shift();
    removing++;
    call(kindOf(rel), 'destroy', { public_id: publicId(rel), invalidate: true })
      .catch((e) => console.warn('Cloudinary delete failed:', rel, e.message))
      .finally(() => { removing--; resolve(); pumpRemoves(); });
  }
}

// Where the browser should fetch uploads/<rel> from.
function url(rel, width = 2400) {
  const kind = kindOf(rel);
  const base = `https://res.cloudinary.com/${cfg.cloud}/${kind}/upload`;
  if (kind === 'image') return `${base}/f_auto,q_auto,c_limit,w_${width}/${publicId(rel)}`; // smaller, faster photos
  return `${base}/${publicId(rel)}${kind === 'raw' ? '' : `.${extOf(rel)}`}`;
}

// Full-quality original, sent as a download.
function downloadUrl(rel) {
  const kind = kindOf(rel);
  return `https://res.cloudinary.com/${cfg.cloud}/${kind}/upload/fl_attachment/${publicId(rel)}${kind === 'raw' ? '' : `.${extOf(rel)}`}`;
}

// ---------- The book's data (db.json) ----------
// The name includes a hash of the secret, so nobody can guess its address.
const dataId = () => `${ROOT}/data/db-${crypto.createHash('sha256').update(cfg.secret).digest('hex').slice(0, 20)}.json`;

async function loadData() {
  const auth = Buffer.from(`${cfg.key}:${cfg.secret}`).toString('base64');
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloud}/resources/raw/upload/${encodeURIComponent(dataId())}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Could not read the book's data from Cloudinary (${res.status})`);
  const info = await res.json();
  const file = await fetch(info.secure_url); // versioned URL, never a stale copy
  if (!file.ok) throw new Error(`Could not download the book's data (${file.status})`);
  return file.json();
}

async function saveData(json) {
  const blob = new Blob([json], { type: 'application/json' });
  await call('raw', 'upload', { public_id: dataId(), overwrite: true, invalidate: true }, { blob, name: 'db.json' });
}

module.exports = { enabled, put, remove, url, downloadUrl, loadData, saveData, kindOf, limits: { photoMB: 10, videoMB: 100, rawMB: 10 } };
