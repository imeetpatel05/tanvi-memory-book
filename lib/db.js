// Tiny JSON-file "database". Everything lives in data/db.json.
// No native modules, so `npm install` works on Windows without build tools.
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(process.env.STORAGE_DIR ? path.resolve(process.env.STORAGE_DIR) : path.join(__dirname, '..'), 'data');
const FILE = path.join(DATA_DIR, 'db.json');

const DEFAULTS = {
  settings: {
    brideName: 'Tanvi Patel',
    groomName: 'Kunjan',
    weddingDate: '',
    story: '',
    letter: '',
    letterFrom: '',
    music: '',
    musicName: '',
    quotes: '',
  },
  wishes: [],
  // Photos and videos: { id, file, type: 'image' | 'video', chapter, name, createdAt }
  memories: [],
  // People (face groups). person: { id, name, relation, isBride, hidden, coverFaceId }
  people: [],
  // face: { id, file, box: [x, y, w, h] (0-1), crop, descriptor: number[128], personId }
  faces: [],
  // Photo files already scanned for faces
  scanned: [],
};

let state;
const cloud = require('./cloud');

// Turn whatever was stored into the current shape (and run one-time fixes).
function adopt(raw) {
  let changed = false;
  state = {
    ...structuredClone(DEFAULTS),
    ...raw,
    settings: { ...DEFAULTS.settings, ...(raw.settings || {}) },
  };
  // The groom's name was added later: fill it in once (it can still be changed in Details).
  if (!state.settings.groomName && !state.groomNameSet) {
    state.settings.groomName = 'Kunjan';
    state.groomNameSet = true;
    changed = true;
  }
  // Older versions had a photo-only "wedding album": move it into memories.
  if (Array.isArray(raw.weddingPhotos)) {
    state.memories.push(...raw.weddingPhotos.map((p) => ({
      id: p.id, file: p.file, type: 'image', chapter: p.caption || 'The wedding', name: '', createdAt: p.createdAt,
    })));
    delete state.weddingPhotos;
    changed = true;
  }
  if (changed) save();
}

function loadLocal() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(FILE)) adopt(JSON.parse(fs.readFileSync(FILE, 'utf8')));
  else { state = structuredClone(DEFAULTS); save(); }
}

// Keep a local copy always; with Cloudinary, also upload it (batched: at most one
// upload in flight, the latest state wins).
let pending = null, inFlight = null, timer = 0;
function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2)); // temp + rename: never half a file
  fs.renameSync(tmp, FILE);
  if (cloud.enabled) {
    pending = JSON.stringify(state);
    clearTimeout(timer);
    timer = setTimeout(pushCloud, 800);
  }
}
async function pushCloud() {
  if (inFlight || pending === null) return inFlight;
  const json = pending;
  pending = null;
  inFlight = cloud.saveData(json)
    .catch((e) => { console.error('Saving to Cloudinary failed, will retry:', e.message); if (pending === null) pending = json; setTimeout(pushCloud, 5000); })
    .finally(() => { inFlight = null; if (pending !== null) pushCloud(); });
  return inFlight;
}
// Wait until everything is safely in Cloudinary (used before the server stops).
async function flush() {
  clearTimeout(timer);
  for (let i = 0; i < 5 && (pending !== null || inFlight); i++) { await pushCloud(); await inFlight; }
}

const ready = cloud.enabled
  ? cloud.loadData().then((raw) => {
    if (raw) { adopt(raw); console.log('Loaded the book from Cloudinary.'); }
    else { console.log('No saved book in Cloudinary yet: starting fresh.'); state = structuredClone(DEFAULTS); save(); }
  })
  : Promise.resolve(loadLocal());

module.exports = { get: () => state, save, ready, flush };
