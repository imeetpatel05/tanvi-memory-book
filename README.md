# Tanvi's Wedding Memory Book 💐

A digital keepsake. Family and friends leave wishes, photos and voice notes. You add the ones people sent on WhatsApp, upload photos and videos into **Memories** (grouped into chapters like Haldi or Sangeet), pick a song, and Tanvi opens it all at `/`: an envelope she taps open, the book itself, and a full-screen slideshow of every wish.

## One page for everyone

Everything lives at `/`:

- **Guests** tap the envelope, enjoy the book, watch the stories, press **▶ Play all wishes** for the big full-screen slideshow of every wish, and **💌 Leave a wish** (hero, wishes section or the floating button). Share `/#wish` in family groups to open the wish form straight away.
- **Memories** shows an automatic slideshow of every uploaded photo and video, with two buttons under it: **🖼️ See all photos & videos** (a full grid with chapter filters; tap any to view and swipe) and **📸 Add yours**.
- **Anyone** can open the **✨ Studio** (floating sparkle button, the "Add yours" button, or the `/#studio` link) and upload photos and videos, with their name and a chapter. No password needed.
- **You (the owner)** open the Studio, tap **🔑 Owner** at the bottom and type your `ADMIN_PASSWORD`. That device then gets the owner tools: delete/move memories, People, Wishes (hide/delete) and Details (letter, names, date, music, share links), plus small ✎ buttons on sections. **🔒 Lock** leaves owner mode.

## Stories

Instagram-style circles under the title: one story per chapter (an event or trip, e.g. "Haldi", "Goa trip") and one per named person. Each story is a short selection (about 10 items spread across the chapter, at most 2 videos), not every upload. Tap right/left, hold to pause, swipe down or Back to close. Rings turn grey once seen and light up again when new photos are added.

## Memories (bulk upload)

In **Studio → Memories**, drop in as many photos and videos as you like (photos up to 50 MB, videos up to 2 GB). They upload three at a time with one overall progress bar; failed files stay selected so you can press Upload again. Keep the tab open until it finishes. iPhone HEIC photos need exporting as JPG first (or set the iPhone camera to "Most Compatible").

## Shared album (like a shared Google Photos album)

Share **yoursite/album** (the album's 🔗 Invite button copies or shares it). Anyone with the link can:
- see every photo and video, newest first, grouped by day, and filter by who added them
- browse **Albums** (one folder per chapter, e.g. "Haldi", "Goa trip") and start a new one
- add photos and videos (the ＋ Add button, or drop files anywhere on the album)
- select several (Select, long-press on a phone, or right-click) and download them at full quality
- select fast: **All**, a day's ✓ for the whole day, or shift-click for a range (laptop)
- delete them all at once, with a few seconds to **Undo**; people delete only what they added,
  the owner anything (Studio → Memories → "Select & delete several at once")

**A link for one event:** `yoursite/upload/Haldi` opens straight to adding photos to the
"Haldi" album (any event name works, even a new one: `/upload/Sangeet Night`).
`yoursite/album/Haldi` just shows that album. Inside an album, 🔗 Invite shares its upload link.

## People (face grouping, like Google Photos)

In **Studio → People**, open **Face scan & settings** at the bottom and press **Scan**. Face recognition runs inside your browser (the [face-api](https://github.com/vladmandic/face-api) library, served from `node_modules`), so photos never leave your computer. It scans memory photos and wish photos (not videos), also checks each photo turned sideways, and groups matching faces into people. Then:

- Tap a group to give it a name and relation (e.g. "Meet", "Brother").
- Tick **This is the bride** on Tanvi's own group so she isn't listed as a separate person.
- If one person was split into several groups, press **Select**, tap them all and press **Same person**. Inside a person, the **Same person?** row suggests look-alike groups to merge (it's only a suggestion: siblings look alike).
- **Select faces** inside a person to move wrong faces out (**Not them** or **Move to…**). Tap any face to swipe through all their photos with the face highlighted; ★ picks the cover.
- New photos can be scanned any time; only unscanned photos are processed.

The book then gets a **You & your people** section: tap a face to see "Tanvi & Meet" with its own slideshow, and a story circle at the top.

## A living opening page

The header is alive: polaroids of real memories float on both sides (a fan of three on phones) and swap every few seconds (tap one to open it); the countdown ticks days · hours · minutes · seconds; wishes/photos/videos count up; a **● Live** badge shows how many people have the book open right now; a ticker cycles through the latest wishes and uploads ("📸 Riya added 12 photos to Haldi · 2 h ago"); and when someone adds a wish or photos while you're looking, a little toast pops up with petals. Soft golden sparkles drift up behind it all (turned off if the device asks for reduced motion).

## Little quotes & the daily countdown card

- **Quotes**: short lines for Tanvi appear between the sections of the book and between wishes in the slideshow. They change every day. Add your own in **Studio → Details → Little quotes** (one per line, `{name}` becomes her first name); yours are used first, along with 30 built-in ones in `public/js/quotes.js`.
- **Countdown card**: tap **📸 Today's countdown card** (or the "days to go" pill) in the header. It draws a 1080×1920 status-sized image with the days left, the names, the date and today's quote. Each day gets a new design (10 themes: Ivory rose, Royal maroon, Haldi marigold, Mehndi, Blush, Midnight gold, Sage garden, Sunset, Lavender, Red bridal, each with its own decoration); ‹ › flips through the others. It's animated (the frame draws itself, the names shimmer, the number counts up, petals/hearts/stars drift, mandalas turn, garlands sway). **🎬 Share video** records an 8-second 1080×1920 video (MP4 in Chrome/Edge/Safari) and opens the phone's share sheet (WhatsApp, Instagram); **🖼️ Share image** shares a still picture. The "Save" links download them instead. On the day it says "Today is the day", and afterwards it counts days of forever.

## The wishes slideshow

**▶ Play all wishes** opens a full-screen slideshow of every wish only: a title card, each wish as a handwritten note (with a little quote card every few wishes) beside the guest's photo (voice-only wishes play aloud while the music dips), then the end card. Photos and videos live in the Memories section instead. Tap the sides to skip, tap the middle (or Space) to pause, F for full screen, M for music, Esc to close.

## Run it on your laptop (Windows)

1. Install **Node.js LTS** from https://nodejs.org (version 18 or newer).
2. Unzip this folder and open it in VS Code.
3. In the VS Code terminal:
   ```
   npm install
   copy .env.example .env
   ```
4. Open `.env` and set `ADMIN_PASSWORD` and `SESSION_SECRET`. Generate random values with:
   ```
   node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
   ```
5. Start it:
   ```
   npm run dev
   ```
   (`npm start` for normal mode; `dev` restarts automatically when you edit code.)
6. Open http://localhost:3000/admin, log in, and fill in **Book details** (groom's name, wedding date, your letter).

## Getting it to family

**Step-by-step guide for free hosting on Render + Cloudinary: see [DEPLOY.md](DEPLOY.md).**

Your laptop's `localhost` only works on your laptop. To share the guest link you need to host it somewhere. Pick a host with a **persistent disk**, because wishes are saved in `data/` and files in `uploads/`. Render (with a Disk), Railway (with a Volume) and a small VPS all work. Set the same `.env` values in the host's environment settings, plus `NODE_ENV=production`.

HTTPS matters: browsers only allow **voice recording** on `https://` sites (or localhost). All the hosts above give you HTTPS automatically.

## Back up your memories

Everything lives in two folders: `data/` (wishes and settings) and `uploads/` (photos and voice notes). Copy both somewhere safe now and then, and especially before giving Tanvi the link.

## Project structure

```
server.js           Express server: routes, uploads, auth
lib/db.js           JSON-file storage (data/db.json)
public/book.html    The whole site (book, wish sheet, secret door, studio)
public/js/book.js   Book rendering, lightbox, music
public/js/wish.js   Leave-a-wish sheet
public/js/studio.js Secret door + studio (memories, wishes, details)
public/js/people-admin.js  Studio People tab (face scan, merge, move)
public/js/stories.js Story circles + story viewer
public/js/reel.js   Full-screen slideshow
public/js/memshow.js Auto-playing slideshow
public/js/voice.js  Voice recorder + photo picker (shared)
public/js/common.js Helpers (DOM builder, upload with progress, API)
public/css/style.css
```

## Ideas to add next

- Download everything as a ZIP for Tanvi to keep offline
- Wishes grouped by side of the family

"$env:APPDATA\fnm\node-versions\v26.14.0\installation\node.exe" server.js