// Copies the book from this computer to Cloudinary: every file in uploads/ and then
// the wishes/settings in data/db.json. Run it once before switching to Render:
//
//   1. put CLOUDINARY_URL=cloudinary://... in your .env
//   2. npm run upload-to-cloudinary
//
// Safe to run again: files already in Cloudinary are skipped. Note that the book's data
// in Cloudinary is REPLACED by this computer's data/db.json, so only run it again
// before people start using the online version (or after downloading it back).
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const cloud = require('../lib/cloud');

const ROOT = process.env.STORAGE_DIR ? path.resolve(process.env.STORAGE_DIR) : path.join(__dirname, '..');
const UPLOADS = path.join(ROOT, 'uploads');
const DB = path.join(ROOT, 'data', 'db.json');

if (!cloud.enabled) {
  console.error('Add CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name> to your .env first.');
  process.exit(1);
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

(async () => {
  if (!fs.existsSync(DB)) { console.error(`Can't find ${DB}`); process.exit(1); }
  const db = JSON.parse(fs.readFileSync(DB, 'utf8'));
  const files = walk(UPLOADS).map((abs) => ({ abs, rel: path.relative(UPLOADS, abs).split(path.sep).join('/') }))
    .filter((f) => /^[\w-]+\/[\w.-]+$/.test(f.rel));
  const MB = 1024 * 1024;
  console.log(`Uploading ${files.length} files (${Math.round(files.reduce((n, f) => n + fs.statSync(f.abs).size, 0) / MB)} MB) to Cloudinary…`);

  let done = 0, next = 0;
  const failed = [];
  const tooBig = [];
  async function worker() {
    while (next < files.length) {
      const f = files[next++];
      const size = fs.statSync(f.abs).size, kind = cloud.kindOf(f.rel);
      const max = kind === 'image' ? cloud.limits.photoMB : kind === 'video' ? cloud.limits.videoMB : cloud.limits.rawMB;
      if (size > max * MB) { tooBig.push(`${f.rel} (${Math.round(size / MB)} MB, limit ${max} MB)`); }
      else {
        try { await cloud.put(f.abs, f.rel, { overwrite: false }); }
        catch (e) { failed.push(`${f.rel}: ${e.message}`); }
      }
      done++;
      if (done % 10 === 0 || done === files.length) process.stdout.write(`\r  ${done} / ${files.length}`);
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  console.log('');

  // Leave out anything that didn't make it, so the online book has no broken pictures.
  const missing = new Set(tooBig.map((t) => t.split(' ')[0]));
  if (missing.size) {
    db.memories = (db.memories || []).filter((m) => !missing.has(m.file));
    for (const w of db.wishes || []) w.photos = (w.photos || []).filter((p) => !missing.has(p));
    db.faces = (db.faces || []).filter((f) => !missing.has(f.file) && !missing.has(f.crop));
    db.scanned = (db.scanned || []).filter((f) => !missing.has(f));
  }
  await cloud.saveData(JSON.stringify(db));
  console.log(`Saved the book's data (${db.wishes?.length || 0} wishes, ${db.memories?.length || 0} memories).`);

  if (tooBig.length) {
    console.log(`\n${tooBig.length} file(s) are too big for Cloudinary's free plan and were skipped:`);
    tooBig.forEach((t) => console.log(`  - ${t}`));
    console.log('They are left out of the online book. Add them again from the Studio online: it shrinks big photos automatically (videos must be under 100 MB).');
  }
  if (failed.length) {
    console.log(`\n${failed.length} file(s) failed; run this again to retry:`);
    failed.slice(0, 20).forEach((t) => console.log(`  - ${t}`));
  }
  console.log(failed.length ? '' : '\nAll done ✓');
})().catch((e) => { console.error(e.message); process.exit(1); });
