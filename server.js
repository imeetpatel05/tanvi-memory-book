require('dotenv').config({ quiet: true });
const express = require('express');
const session = require('express-session');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('./lib/db');
const cloud = require('./lib/cloud');

// ---------- Config ----------
const missing = ['ADMIN_PASSWORD', 'SESSION_SECRET'].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing in .env: ${missing.join(', ')}. Copy .env.example to .env and fill it in.`);
  process.exit(1);
}
const { ADMIN_PASSWORD, SESSION_SECRET } = process.env;
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// STORAGE_DIR (optional): one folder that holds both data/ and uploads/, e.g. a host's
// persistent disk mounted at /data. Without it, they sit next to server.js as before.
const STORAGE_DIR = process.env.STORAGE_DIR ? path.resolve(process.env.STORAGE_DIR) : __dirname;
const UPLOAD_DIR = path.join(STORAGE_DIR, 'uploads');
// form field name -> folder inside uploads/
const FOLDERS = { photos: 'wishes', voice: 'voice', memories: 'memories', music: 'music', faces: 'faces' };
for (const f of [...Object.values(FOLDERS), 'wedding']) fs.mkdirSync(path.join(UPLOAD_DIR, f), { recursive: true });

// Allowed file types -> extension we save them with
const EXT = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif',
  'audio/webm': '.webm', 'audio/ogg': '.ogg', 'audio/opus': '.ogg', 'audio/mpeg': '.mp3', 'audio/mp3': '.mp3',
  'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/aac': '.aac', 'audio/wav': '.wav', 'audio/x-wav': '.wav',
  'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'video/x-m4v': '.m4v', 'video/3gpp': '.3gp',
};
// Some browsers (especially on Windows) send no type for e.g. WhatsApp .opus files,
// so fall back to the file extension.
const TYPE_BY_EXT = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  '.webm': 'audio/webm', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/x-m4v', '.3gp': 'video/3gpp',
};
function detectType(file) {
  let t = String(file.mimetype || '').split(';')[0].trim().toLowerCase();
  if (!EXT[t]) t = TYPE_BY_EXT[path.extname(file.originalname || '').toLowerCase()] || null;
  // A .webm in the memories section is a video, not a voice note.
  if (t === 'audio/webm' && file.fieldname === 'memories') t = 'video/webm';
  return t;
}
// Which kinds of file each field accepts
const ACCEPTS = {
  photos: ['image/'], voice: ['audio/'], music: ['audio/'], memories: ['image/', 'video/'], faces: ['image/'],
};
const ACCEPT_LABEL = {
  photos: 'image (JPG, PNG, WebP, GIF)', voice: 'audio', music: 'audio (MP3, M4A, OGG, WAV)',
  memories: 'photo (JPG, PNG, WebP, GIF) or video (MP4, MOV, WebM)', faces: 'image',
};

// ---------- Uploads ----------
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(UPLOAD_DIR, FOLDERS[file.fieldname])),
  filename: (req, file, cb) => cb(null, crypto.randomUUID() + EXT[detectType(file)]),
});
function fileFilter(req, file, cb) {
  const type = detectType(file);
  const ok = type && ACCEPTS[file.fieldname]?.some((prefix) => type.startsWith(prefix));
  if (ok) return cb(null, true);
  const err = new Error(`"${file.originalname}" isn't a supported ${ACCEPT_LABEL[file.fieldname] || ''} file.`);
  err.status = 400;
  cb(err);
}
const MB = 1024 * 1024;
// With Cloudinary's free plan, photos can be up to 10 MB and videos up to 100 MB.
const LIMITS = cloud.enabled ? { photoMB: 10, videoMB: 100 } : { photoMB: 50, videoMB: 2048 };

// After multer saves a file, copy it to Cloudinary (when enabled) and drop the local copy.
// The stored path (e.g. "memories/abc.jpg") stays the same either way.
async function toCloud(req, res, next) {
  const files = uploadedFiles(req);
  if (!cloud.enabled || !files.length) return next();
  const done = [];
  try {
    for (let i = 0; i < files.length; i += 3) {
      await Promise.all(files.slice(i, i + 3).map(async (f) => {
        const r = rel(f);
        if (cloud.kindOf(r) === 'image' && f.size > LIMITS.photoMB * MB) throw Object.assign(new Error(`"${f.originalname}" is over ${LIMITS.photoMB} MB.`), { status: 400 });
        await cloud.put(f.path, r);
        done.push(r);
      }));
    }
    files.forEach((f) => fs.rm(f.path, { force: true }, () => {}));
    next();
  } catch (err) {
    done.forEach((r) => cloud.remove(r));
    next(err);
  }
}

const wishUpload = [multer({ storage, fileFilter, limits: { fileSize: 15 * MB, files: 6 } })
  .fields([{ name: 'photos', maxCount: 5 }, { name: 'voice', maxCount: 1 }]), toCloud];
// The admin page sends memories a few files at a time, so a selection of
// hundreds of photos and videos never has to fit in one request.
const memoriesUpload = [multer({ storage, fileFilter, limits: { fileSize: LIMITS.videoMB * MB, files: 20 } })
  .array('memories', 20), toCloud];
const facesUpload = [multer({ storage, fileFilter, limits: { fileSize: 2 * MB, files: 80, fieldSize: 2 * MB } })
  .array('faces', 80), toCloud];
const musicUpload = [multer({ storage, fileFilter, limits: { fileSize: 30 * MB, files: 1 } })
  .single('music'), toCloud];

// ---------- Helpers ----------
const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const rel = (f) => path.relative(UPLOAD_DIR, f.path).split(path.sep).join('/');
const uploadedFiles = (req) => (!req.files ? (req.file ? [req.file] : [])
  : Array.isArray(req.files) ? req.files : Object.values(req.files).flat());

function removeFiles(relPaths) {
  for (const p of relPaths) {
    if (!p) continue;
    const abs = path.resolve(UPLOAD_DIR, p);
    if (!abs.startsWith(UPLOAD_DIR + path.sep)) continue;
    fs.rm(abs, { force: true }, () => {});
    if (cloud.enabled) cloud.remove(p);
  }
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function limiter(max, windowMs, message) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const list = (hits.get(req.ip) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) return res.status(429).json({ error: message });
    list.push(now);
    hits.set(req.ip, list);
    next();
  };
}

// The owner stays unlocked on a device through a signed cookie, so a server restart
// (Render's free plan sleeps) doesn't log them out. Changing ADMIN_PASSWORD logs everyone out.
const OWNER_COOKIE = 'mb_owner';
const ownerToken = crypto.createHmac('sha256', SESSION_SECRET).update(`owner:${ADMIN_PASSWORD}`).digest('hex');
function isOwner(req) {
  if (req.session.isAdmin) return true;
  const c = (req.headers.cookie || '').split(/;\s*/).find((x) => x.startsWith(`${OWNER_COOKIE}=`));
  if (c && safeEqual(c.slice(OWNER_COOKIE.length + 1), ownerToken)) { req.session.isAdmin = true; return true; }
  return false;
}
// Each browser that adds photos gets its own random id (no name, nothing
// personal), so people can remove what they added themselves.
const UID_COOKIE = 'mb_uid';
function uidOf(req, res) {
  const c = (req.headers.cookie || '').split(/;\s*/).find((x) => x.startsWith(`${UID_COOKIE}=`));
  const v = c && c.slice(UID_COOKIE.length + 1);
  if (v && /^[a-f0-9]{32}$/.test(v)) return v;
  if (!res) return '';
  const id = crypto.randomBytes(16).toString('hex');
  res.cookie(UID_COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: IS_PROD, maxAge: 2 * 365 * 24 * 60 * 60 * 1000 });
  return id;
}
// What a visitor sees of a memory: never the uploader id, only whether it is theirs.
const memoryOut = (req) => { const me = uidOf(req); return ({ uid, ...m }) => ({ ...m, mine: !!me && uid === me }); };

const requireAdmin = (req, res, next) =>
  isOwner(req) ? next() : res.status(401).json({ error: 'Please log in.' });

function handleWish(source) {
  return (req, res) => {
    const name = clean(req.body.name, 60);
    const relation = clean(req.body.relation, 60);
    const message = clean(req.body.message, 2000);
    const photos = (req.files?.photos || []).map(rel);
    const voice = req.files?.voice?.[0] ? rel(req.files.voice[0]) : null;

    let error = null;
    if (!name) error = 'Please add your name.';
    else if (!message && !photos.length && !voice) error = 'Add a message, a photo or a voice note.';
    if (error) {
      removeFiles(uploadedFiles(req).map(rel));
      return res.status(400).json({ error });
    }

    const wish = {
      id: crypto.randomUUID(), name, relation, message, photos, voice,
      source, hidden: false, createdAt: new Date().toISOString(),
    };
    db.get().wishes.push(wish);
    db.save();
    res.status(201).json({ ok: true, id: wish.id });
  };
}

// ---------- App ----------
const app = express();
if (IS_PROD) app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: IS_PROD, maxAge: 365 * 24 * 60 * 60 * 1000 },
}));

// Public: basic info for the guest page
app.get('/api/info', (req, res) => {
  const { brideName, groomName, weddingDate } = db.get().settings;
  res.json({ brideName, groomName, weddingDate, wishCount: db.get().wishes.filter((w) => !w.hidden).length });
});

// Public: guests leave a wish
app.post('/api/wishes',
  limiter(15, 60 * 60 * 1000, 'Too many submissions from here. Please try again in a while.'),
  wishUpload, handleWish('guest'));

// Admin auth
app.post('/api/admin/login', limiter(10, 15 * 60 * 1000, 'Too many attempts. Wait 15 minutes.'), (req, res) => {
  if (!safeEqual(req.body?.password || '', ADMIN_PASSWORD)) return res.status(401).json({ error: 'Wrong password.' });
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'Could not log in.' });
    req.session.isAdmin = true;
    res.cookie(OWNER_COOKIE, ownerToken, { httpOnly: true, sameSite: 'lax', secure: IS_PROD, maxAge: 365 * 24 * 60 * 60 * 1000 });
    res.json({ ok: true });
  });
});
app.post('/api/admin/logout', (req, res) => { res.clearCookie(OWNER_COOKIE); req.session.destroy(() => res.json({ ok: true })); });
// Is this device unlocked for editing? (no error for guests)
app.get('/api/admin/me', (req, res) => res.json({ editor: isOwner(req) }));

// Admin: wishes
app.get('/api/admin/wishes', requireAdmin, (req, res) => res.json(db.get().wishes.slice().reverse()));
app.post('/api/admin/wishes', requireAdmin, wishUpload, handleWish('added-by-you'));
app.patch('/api/admin/wishes/:id', requireAdmin, (req, res) => {
  const wish = db.get().wishes.find((w) => w.id === req.params.id);
  if (!wish) return res.status(404).json({ error: 'Wish not found.' });
  if (typeof req.body.hidden === 'boolean') wish.hidden = req.body.hidden;
  db.save();
  res.json(wish);
});
app.delete('/api/admin/wishes/:id', requireAdmin, (req, res) => {
  const data = db.get();
  const i = data.wishes.findIndex((w) => w.id === req.params.id);
  if (i === -1) return res.status(404).json({ error: 'Wish not found.' });
  const [wish] = data.wishes.splice(i, 1);
  db.save();
  removeFiles([...wish.photos, wish.voice]);
  dropFacesFor(wish.photos);
  res.json({ ok: true });
});

// Admin: memories (photos and videos, grouped into chapters)
app.get('/api/admin/memories', requireAdmin, (req, res) => res.json(db.get().memories));
// Anyone can add photos and videos from the Studio (no password). The owner
// is not rate-limited; everyone else gets a generous hourly allowance.
const guestUploadLimit = limiter(500, 60 * 60 * 1000, 'That is a lot of uploads from here. Please try again in a while.');
app.post(['/api/memories', '/api/admin/memories'],
  (req, res, next) => (isOwner(req) ? next() : guestUploadLimit(req, res, next)),
  memoriesUpload, (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'Choose at least one photo or video.' });
  const chapter = clean(req.body.chapter, 80);
  const by = clean(req.body.by, 60);
  const uid = uidOf(req, res);
  const added = files.map((f) => ({
    id: crypto.randomUUID(),
    file: rel(f),
    type: detectType(f).startsWith('video/') ? 'video' : 'image',
    chapter,
    name: clean(f.originalname, 120),
    by,
    uid,
    createdAt: new Date().toISOString(),
  }));
  db.get().memories.push(...added);
  db.save();
  res.status(201).json(added.map(memoryOut(req)).map((m) => ({ ...m, mine: true })));
});
app.patch('/api/admin/memories/:id', requireAdmin, (req, res) => {
  const item = db.get().memories.find((m) => m.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Memory not found.' });
  if ('chapter' in (req.body || {})) item.chapter = clean(req.body.chapter, 80);
  db.save();
  res.json(item);
});
// The owner can remove anything; everyone else only what they added themselves.
app.delete(['/api/admin/memories/:id', '/api/memories/:id'], (req, res) => {
  const data = db.get();
  const i = data.memories.findIndex((m) => m.id === req.params.id);
  if (i === -1) return res.status(404).json({ error: 'Memory not found.' });
  const me = uidOf(req);
  if (!isOwner(req) && !(me && data.memories[i].uid === me)) return res.status(403).json({ error: 'Only the person who added this (or the owner) can remove it.' });
  const [item] = data.memories.splice(i, 1);
  db.save();
  removeFiles([item.file]);
  dropFacesFor([item.file]);
  res.json({ ok: true });
});

// Remove several at once (the album's Select → Remove). One save, one answer.
// Body: { ids: [...] }. Anything the visitor may not remove is left alone.
app.post('/api/memories/remove', (req, res) => {
  const ids = new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(String).slice(0, 2000));
  if (!ids.size) return res.status(400).json({ error: 'Nothing chosen.' });
  const data = db.get(), owner = isOwner(req), me = uidOf(req);
  const gone = [];
  let denied = 0;
  data.memories = data.memories.filter((m) => {
    if (!ids.has(m.id)) return true;
    if (owner || (me && m.uid === me)) { gone.push(m); return false; }
    denied++;
    return true;
  });
  if (gone.length) {
    db.save();
    removeFiles(gone.map((m) => m.file));
    dropFacesFor(gone.map((m) => m.file));
  }
  res.json({ removed: gone.length, denied });
});

// ---------- People: faces found in photos, grouped like Google Photos ----------
// Faces are detected in the admin's own browser (nothing leaves the computer);
// the server stores them and groups matching faces into people.
const MATCH = 0.5; // face distance below which two faces count as the same person
function faceDistance(a, b) {
  let s = 0;
  for (let k = 0; k < a.length; k++) { const d = a[k] - b[k]; s += d * d; }
  return Math.sqrt(s);
}
function bestPerson(data, descriptor, exclude = new Set()) {
  const groups = new Map();
  for (const f of data.faces) {
    if (!f.personId || exclude.has(f.personId)) continue;
    if (!groups.has(f.personId)) groups.set(f.personId, []);
    groups.get(f.personId).push(f.descriptor);
  }
  let best = null, bestD = Infinity;
  for (const [pid, list] of groups) {
    const mean = list[0].map((_, k) => list.reduce((s, d) => s + d[k], 0) / list.length);
    const d = Math.min(faceDistance(descriptor, mean), ...list.map((x) => faceDistance(descriptor, x) + 0.04));
    if (d < bestD) { bestD = d; best = pid; }
  }
  return bestD < MATCH ? best : null;
}
const newPerson = (data) => {
  const p = { id: crypto.randomUUID(), name: '', relation: '', isBride: false, hidden: false, coverFaceId: null };
  data.people.push(p);
  return p;
};
// Photo files whose faces we keep: memories (photos) and wish photos.
const knownPhotos = (data) => new Set([
  ...data.memories.filter((m) => m.type === 'image').map((m) => m.file),
  ...data.wishes.flatMap((w) => w.photos),
]);
function pruneEmptyPeople(data) {
  const used = new Set(data.faces.map((f) => f.personId));
  data.people = data.people.filter((p) => used.has(p.id));
  for (const p of data.people) {
    if (p.coverFaceId && !data.faces.some((f) => f.id === p.coverFaceId && f.personId === p.id)) p.coverFaceId = null;
  }
}
function dropFacesFor(files) {
  const data = db.get();
  const gone = new Set(files);
  removeFiles(data.faces.filter((f) => gone.has(f.file)).map((f) => f.crop));
  data.faces = data.faces.filter((f) => !gone.has(f.file));
  data.scanned = data.scanned.filter((f) => !gone.has(f));
  pruneEmptyPeople(data);
  db.save();
}
const publicFace = ({ descriptor, ...f }) => f;
function peopleView(data) {
  return {
    people: data.people.map((p) => ({
      ...p,
      faceCount: data.faces.filter((f) => f.personId === p.id).length,
      photoCount: new Set(data.faces.filter((f) => f.personId === p.id).map((f) => f.file)).size,
    })),
    faces: data.faces.map(publicFace),
    scanned: data.scanned,
  };
}

app.get('/api/admin/people', requireAdmin, (req, res) => res.json(peopleView(db.get())));

// One photo's faces: meta = { file, faces: [{ box, descriptor }] }, plus one crop image per face.
app.post('/api/admin/faces', requireAdmin, facesUpload, (req, res) => {
  const data = db.get();
  const crops = req.files || [];
  let meta;
  try { meta = JSON.parse(req.body.meta || '{}'); } catch { meta = {}; }
  const fail = (msg) => { removeFiles(crops.map(rel)); res.status(400).json({ error: msg }); };
  if (!knownPhotos(data).has(meta.file)) return fail('Unknown photo.');
  if (data.scanned.includes(meta.file)) { removeFiles(crops.map(rel)); return res.json(peopleView(data)); }
  const faces = Array.isArray(meta.faces) ? meta.faces : [];
  if (faces.length !== crops.length) return fail('Face data and crops do not match.');
  const valid = faces.every((f) => Array.isArray(f.descriptor) && f.descriptor.length === 128 && f.descriptor.every(Number.isFinite)
    && Array.isArray(f.box) && f.box.length === 4 && f.box.every((n) => Number.isFinite(n) && n >= 0 && n <= 1));
  if (!valid) return fail('Bad face data.');

  const inThisPhoto = new Set(); // two faces in one photo are never the same person
  faces.forEach((f, k) => {
    const descriptor = f.descriptor.map((n) => Math.round(n * 10000) / 10000);
    const personId = bestPerson(data, descriptor, inThisPhoto) || newPerson(data).id;
    inThisPhoto.add(personId);
    data.faces.push({ id: crypto.randomUUID(), file: meta.file, box: f.box, crop: rel(crops[k]), descriptor, personId });
  });
  data.scanned.push(meta.file);
  db.save();
  res.status(201).json(peopleView(data));
});

app.patch('/api/admin/people/:id', requireAdmin, (req, res) => {
  const data = db.get();
  const p = data.people.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'Person not found.' });
  const b = req.body || {};
  if ('name' in b) p.name = clean(b.name, 60);
  if ('relation' in b) p.relation = clean(b.relation, 60);
  if (typeof b.hidden === 'boolean') p.hidden = b.hidden;
  if (typeof b.isBride === 'boolean') {
    if (b.isBride) data.people.forEach((x) => (x.isBride = false));
    p.isBride = b.isBride;
  }
  if ('coverFaceId' in b && data.faces.some((f) => f.id === b.coverFaceId && f.personId === p.id)) p.coverFaceId = b.coverFaceId;
  db.save();
  res.json(peopleView(data));
});

// Several groups are the same person: merge them all at once.
// Keeps the bride / named / biggest group unless `into` is given.
app.post('/api/admin/people/merge', requireAdmin, (req, res) => {
  const data = db.get();
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const group = data.people.filter((p) => ids.includes(p.id));
  if (group.length < 2) return res.status(400).json({ error: 'Choose at least two.' });
  const size = (p) => data.faces.filter((f) => f.personId === p.id).length;
  const into = group.find((p) => p.id === req.body.into)
    || group.slice().sort((a, b) => (b.isBride - a.isBride) || (!!b.name - !!a.name) || size(b) - size(a))[0];
  for (const p of group) {
    if (p === into) continue;
    data.faces.forEach((f) => { if (f.personId === p.id) f.personId = into.id; });
    if (!into.name && p.name) { into.name = p.name; into.relation = into.relation || p.relation; }
    into.isBride = into.isBride || p.isBride;
  }
  pruneEmptyPeople(data);
  db.save();
  res.json({ ...peopleView(data), into: into.id });
});

// Groups whose faces look like :id (to suggest "same person?").
app.get('/api/admin/people/:id/similar', requireAdmin, (req, res) => {
  const data = db.get();
  const mean = (pid) => {
    const list = data.faces.filter((f) => f.personId === pid).map((f) => f.descriptor);
    return list.length ? list[0].map((_, k) => list.reduce((s, d) => s + d[k], 0) / list.length) : null;
  };
  const me = mean(req.params.id);
  if (!me) return res.json([]);
  const out = data.people.filter((p) => p.id !== req.params.id)
    .map((p) => ({ id: p.id, d: faceDistance(me, mean(p.id)) }))
    .filter((x) => x.d < 0.62).sort((a, b) => a.d - b.d).slice(0, 12).map((x) => x.id);
  res.json(out);
});

// Move several faces at once: to `personId`, or together into one new person.
app.post('/api/admin/faces/move', requireAdmin, (req, res) => {
  const data = db.get();
  const ids = new Set(Array.isArray(req.body?.ids) ? req.body.ids : []);
  const faces = data.faces.filter((f) => ids.has(f.id));
  if (!faces.length) return res.status(400).json({ error: 'Choose some faces.' });
  const target = (req.body.personId && data.people.find((p) => p.id === req.body.personId)) || newPerson(data);
  faces.forEach((f) => (f.personId = target.id));
  pruneEmptyPeople(data);
  db.save();
  res.json({ ...peopleView(data), into: target.id });
});

// Same person split in two: move every face of :id into `into`.
app.post('/api/admin/people/:id/merge', requireAdmin, (req, res) => {
  const data = db.get();
  const from = data.people.find((x) => x.id === req.params.id);
  const into = data.people.find((x) => x.id === req.body?.into);
  if (!from || !into || from === into) return res.status(400).json({ error: 'Choose two different people.' });
  data.faces.forEach((f) => { if (f.personId === from.id) f.personId = into.id; });
  if (!into.name) { into.name = from.name; into.relation = into.relation || from.relation; }
  into.isBride = into.isBride || from.isBride;
  pruneEmptyPeople(data);
  db.save();
  res.json(peopleView(data));
});

// "Not this person": move a face to someone else, or to a new unnamed person.
app.patch('/api/admin/faces/:id', requireAdmin, (req, res) => {
  const data = db.get();
  const f = data.faces.find((x) => x.id === req.params.id);
  if (!f) return res.status(404).json({ error: 'Face not found.' });
  const target = req.body?.personId && data.people.find((p) => p.id === req.body.personId);
  f.personId = target ? target.id : newPerson(data).id;
  pruneEmptyPeople(data);
  db.save();
  res.json(peopleView(data));
});

// Start over: forget every face and person (photos are untouched).
app.delete('/api/admin/people', requireAdmin, (req, res) => {
  const data = db.get();
  removeFiles(data.faces.map((f) => f.crop));
  data.faces = []; data.people = []; data.scanned = [];
  db.save();
  res.json(peopleView(data));
});

// Admin: background music for the book
app.post('/api/admin/music', requireAdmin, musicUpload, (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a song file.' });
  const s = db.get().settings;
  const old = s.music;
  s.music = rel(req.file);
  s.musicName = clean(req.file.originalname, 120);
  db.save();
  if (old) removeFiles([old]);
  res.status(201).json(s);
});
app.delete('/api/admin/music', requireAdmin, (req, res) => {
  const s = db.get().settings;
  if (s.music) removeFiles([s.music]);
  s.music = '';
  s.musicName = '';
  db.save();
  res.json(s);
});

// Admin: book settings
const SETTING_LIMITS = { brideName: 60, groomName: 60, weddingDate: 20, story: 4000, letter: 6000, letterFrom: 60, quotes: 4000 };
app.get('/api/admin/settings', requireAdmin, (req, res) => res.json(db.get().settings));
app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const s = db.get().settings;
  for (const [key, max] of Object.entries(SETTING_LIMITS)) {
    if (key in (req.body || {})) s[key] = clean(req.body[key], max);
  }
  db.save();
  res.json(s);
});

// The book: open to anyone with the link
app.get('/api/book', (req, res) => {
  const { settings, wishes, memories, people, faces } = db.get();
  const shownWishes = wishes.filter((w) => !w.hidden);
  const visible = new Set([...memories.filter((m) => m.type === 'image').map((m) => m.file), ...shownWishes.flatMap((w) => w.photos)]);
  const peopleOut = people.filter((p) => p.name && !p.hidden && !p.isBride).map((p) => {
    const mine = faces.filter((f) => f.personId === p.id && visible.has(f.file));
    const cover = mine.find((f) => f.id === p.coverFaceId) || mine[0];
    return { id: p.id, name: p.name, relation: p.relation, cover: cover?.crop, photos: [...new Set(mine.map((f) => f.file))] };
  }).filter((p) => p.photos.length).sort((a, b) => b.photos.length - a.photos.length);
  res.json({
    settings,
    wishes: shownWishes.map(({ hidden, source, ...w }) => w),
    memories: memories.map(memoryOut(req)),
    people: peopleOut,
    limits: LIMITS,
  });
});
// Live: who's looking at the book right now, and has anything new arrived?
// Each open page calls this every ~20 s with a random id (nothing personal).
const visitors = new Map(); // id -> last seen (ms)
app.get('/api/live', (req, res) => {
  const now = Date.now();
  const id = clean(req.query.id, 40);
  if (id) visitors.set(id, now);
  for (const [k, t] of visitors) if (now - t > 60 * 1000) visitors.delete(k);
  const { wishes, memories } = db.get();
  const shown = wishes.filter((w) => !w.hidden);
  res.json({
    online: Math.max(1, visitors.size),
    wishes: shown.length,
    memories: memories.length,
    last: [...shown.map((w) => w.createdAt), ...memories.map((m) => m.createdAt)].sort().pop() || null,
  });
});

// One site: the book is the home page; guests leave wishes and you edit from inside it.
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'book.html')));
app.get('/book', (req, res) => res.redirect('/')); // old links still work
app.get('/wish', (req, res) => res.redirect('/#wish'));
app.get('/admin', (req, res) => res.redirect('/#studio'));
app.get('/album', (req, res) => res.redirect('/#album')); // the shared album link
// One event's album, and a link straight to adding photos to that event:
//   /album/Haldi   and   /upload/Haldi
app.get('/album/:event', (req, res) => res.redirect(`/#album=${encodeURIComponent(clean(req.params.event, 80))}`));
app.get('/upload/:event', (req, res) => res.redirect(`/#upload=${encodeURIComponent(clean(req.params.event, 80))}`));
app.get('/upload', (req, res) => res.redirect('/#upload='));

// Download a photo or video at full quality, with its original name.
app.get('/download/:id', (req, res) => {
  const m = db.get().memories.find((x) => x.id === req.params.id);
  if (!m) return res.status(404).send('Not found');
  if (cloud.enabled) return res.redirect(cloud.downloadUrl(m.file));
  const ext = path.extname(m.file);
  const name = (m.name && m.name.toLowerCase().endsWith(ext.toLowerCase())) ? m.name : `memory-${m.id.slice(0, 8)}${ext}`;
  res.download(path.join(UPLOAD_DIR, m.file), name);
});

if (cloud.enabled) {
  // Files live in Cloudinary: send the browser there (fast, and smaller photos).
  app.get('/uploads/*', (req, res) => {
    const p = decodeURIComponent(req.path.slice('/uploads/'.length));
    if (!/^[\w-]+\/[\w.-]+$/.test(p)) return res.status(404).end();
    const w = [200, 480, 600, 900].includes(Number(req.query.w)) ? Number(req.query.w) : 2400; // thumbnails
    res.set('Cache-Control', 'public, max-age=86400').redirect(302, cloud.url(p, w));
  });
} else {
  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));
}
// In-browser face recognition (used by the admin People tab)
const FACE_API = path.join(__dirname, 'node_modules', '@vladmandic', 'face-api');
app.use('/vendor/face-api/model', express.static(path.join(FACE_API, 'model'), { maxAge: '30d' }));
app.get('/vendor/face-api/face-api.js', (req, res) => res.sendFile(path.join(FACE_API, 'dist', 'face-api.js')));
app.use(express.static(path.join(__dirname, 'public')));

// Errors
app.use((err, req, res, next) => {
  removeFiles(uploadedFiles(req).map(rel));
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'One of the files is too big.'
      : ['LIMIT_FILE_COUNT', 'LIMIT_UNEXPECTED_FILE'].includes(err.code) ? 'Too many files at once.'
      : err.message;
    return res.status(400).json({ error: msg });
  }
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong.' });
});

// Start once the book's data is loaded (from Cloudinary, it takes a moment).
db.ready.then(() => app.listen(PORT, () => {
  console.log(`\nMemory book running:`);
  console.log(`  The book:          http://localhost:${PORT}/`);
  console.log(`  Leave a wish link: http://localhost:${PORT}/#wish`);
  console.log('  Anyone can add photos and videos from the Studio (the sparkle button).');
  console.log('  Owner tools: open the Studio, tap "Owner" at the bottom and type your ADMIN_PASSWORD.');
  console.log(cloud.enabled ? '  Storage: Cloudinary\n' : '  Storage: this computer (data/ and uploads/)\n');
})).catch((err) => {
  // Never start with an empty book if the saved one couldn't be read: better to retry.
  console.error('Could not load the book:', err.message);
  process.exit(1);
});

// Render stops the server when it sleeps or redeploys: finish saving first.
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    try { await db.flush(); } finally { process.exit(0); }
  });
}
