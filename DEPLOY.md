# Putting the memory book online (free: Render + Cloudinary)

- **Render** runs the website for free, with an `https://…onrender.com` address.
- **Cloudinary** keeps the photos, videos, voice notes and wishes for free (about 25 GB).

About 30 minutes. No server to look after, and your laptop can be off.

**Free-plan limits to know**
- The site **sleeps after 15 minutes with no visitors**; the next visitor waits about
  30–50 seconds while it wakes up. (See step 6 to keep it awake.)
- Each **video** upload must be under **100 MB** (about 1–2 minutes of phone video).
  Big **photos** are shrunk automatically before uploading.

---

## 1. Cloudinary (photo storage)

1. Sign up free at <https://cloudinary.com/users/register_free>.
2. Open **Settings (⚙) → API Keys** (or the Dashboard).
3. Copy the **API environment variable**. It looks like
   `cloudinary://123456789012345:AbCdEf...@your-cloud-name`
   (click the eye icon to show the secret). Keep it private: it's the key to your photos.

## 2. Copy your existing photos and wishes to Cloudinary

On your laptop, open `.env` in the project folder and add a line:

```
CLOUDINARY_URL=cloudinary://123456789012345:AbCdEf...@your-cloud-name
```

Then in the terminal (project folder):

```powershell
& "$env:APPDATA\fnm\node-versions\v26.14.0\installation\node.exe" scripts/upload-to-cloudinary.js
```

(Same as `npm run upload-to-cloudinary`, which only works if `npm` is set up in your terminal.)

It uploads everything (about 690 files, 350 MB, so give it a while) and then the wishes
and settings. Run it again if it says some files failed: it skips what's already there.

> **Afterwards, put a `#` in front of that `CLOUDINARY_URL` line in `.env`.**
> From now on the online book is the real one. With the line active, your laptop's
> server would edit the online book too.

## 3. Put the code on GitHub (private)

Render takes the website code from GitHub. Your photos, wishes and `.env` are **not**
uploaded (they're listed in `.gitignore`).

1. Make a free account at <https://github.com>.
2. Click **+ → New repository** → name `tanvi-memory-book` → **Private** → don't add a
   README → **Create repository**.
3. In the terminal (project folder), replace `YOUR-NAME` with your GitHub username:

```powershell
git init
git add .
git commit -m "Memory book"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/tanvi-memory-book.git
git push -u origin main
```

A browser window asks you to sign in to GitHub the first time.

## 4. Render (the website)

1. Sign up at <https://render.com> with **GitHub**, and allow it to see the
   `tanvi-memory-book` repository.
2. Click **New + → Blueprint** → choose `tanvi-memory-book` → it reads `render.yaml`.
3. It asks for two values:
   - **ADMIN_PASSWORD**: your owner key (for Studio → 🔑 Owner)
   - **CLOUDINARY_URL**: the `cloudinary://…` value from step 1
4. Click **Apply**. The first build takes a few minutes. When it says **Live**, open the
   link at the top, e.g. `https://tanvi-memory-book.onrender.com`.

## 5. Check it and share

- Open the book: wishes, memories and people should all be there.
- Leave a test wish and upload a test photo from the Studio, then delete them as owner.
- Share:
  - the book: `https://tanvi-memory-book.onrender.com/`
  - "Leave a wish": `https://tanvi-memory-book.onrender.com/#wish`
  - the shared album (see, add and download photos): `https://tanvi-memory-book.onrender.com/album`

## 6. Optional: keep it awake

Render's free plan gives 750 hours a month, enough for one site running all the time.
To stop it falling asleep, make a free monitor at <https://uptimerobot.com>:
**Add New Monitor → HTTP(s)** → URL `https://tanvi-memory-book.onrender.com/api/info` →
every **5 minutes**. It visits the site every 5 minutes, so it never sleeps.

---

## Updating the website later

After changing code on your laptop:

```powershell
git add .
git commit -m "Update"
git push
```

Render rebuilds and publishes it by itself in a few minutes. Wishes and photos are safe
in Cloudinary.

## Good to know

- **Owner login** lasts a year on each device, even when the site sleeps.
- **Change the owner key:** Render → your service → **Environment** → edit
  `ADMIN_PASSWORD` → Save (the site restarts; everyone is logged out of owner mode).
- **See your files:** Cloudinary → **Media Library** → folder `memorybook`.
- **Logs** if something looks wrong: Render → your service → **Logs**.
- **iPhone videos (.mov)** can fail to play in Chrome. If one doesn't play, export it as MP4
  (or set the iPhone camera to "Most Compatible") and upload it again.
