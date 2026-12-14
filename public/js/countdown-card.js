// Daily countdown card: a 1080×1920 card (Instagram / WhatsApp status size)
// with the days left, the couple's names and today's quote. The design changes
// every day (colour theme + decoration chosen from the date); ‹ › flips through
// the others. It is animated: the frame draws itself, the names shimmer, the
// number counts up, petals/hearts/stars drift and the mandala turns.
// Share or save it as a video (for a moving status) or as a still image.
const CountdownCard = (() => {
  const W = 1080, H = 1920, VIDEO_SECONDS = 8;
  const THEMES = [
    { name: 'Ivory rose', bg: ['#fbf6ee', '#f3e1da'], ink: '#7a1e2c', soft: '#b8893b', text: '#5c4a4e', deco: 'petals' },
    { name: 'Royal maroon', bg: ['#5c1520', '#2a0a10'], ink: '#f5e1b5', soft: '#d9b46a', text: '#f3e6e8', deco: 'stars' },
    { name: 'Haldi marigold', bg: ['#ffd36e', '#f29a2e'], ink: '#7a2a0c', soft: '#fff3d1', text: '#5a2a10', deco: 'marigold' },
    { name: 'Mehndi', bg: ['#6b7b3a', '#38421c'], ink: '#fff4dc', soft: '#e3c98a', text: '#f4ecd4', deco: 'mandala' },
    { name: 'Blush', bg: ['#ffe4ea', '#f7b7c6'], ink: '#8c2142', soft: '#c45a7c', text: '#6e3346', deco: 'hearts' },
    { name: 'Midnight gold', bg: ['#1c2340', '#0b0f22'], ink: '#f0cf7b', soft: '#c9a55a', text: '#e6e1d3', deco: 'stars' },
    { name: 'Sage garden', bg: ['#e7eedd', '#c5d4b4'], ink: '#3d5530', soft: '#8aa173', text: '#43503b', deco: 'leaves' },
    { name: 'Sunset', bg: ['#ffb38a', '#9c3d6b'], ink: '#fff7ec', soft: '#ffe0b8', text: '#fff1e6', deco: 'petals' },
    { name: 'Lavender', bg: ['#efe6fb', '#c9b5ea'], ink: '#4b2a7a', soft: '#8c6bc0', text: '#4a3b62', deco: 'mandala' },
    { name: 'Red bridal', bg: ['#b3122e', '#5e0716'], ink: '#ffe9b0', soft: '#f2c46b', text: '#ffeef0', deco: 'marigold' },
  ];

  let root, canvas, info, settings, offset = 0;
  let card = null;            // everything prepared for the current design
  let readyVideo = null;      // the last recorded video, kept until the design changes
  let raf = 0, start = 0, recording = false;

  // ---------- Helpers ----------
  function rng(seed) { // small seeded random, so a day always gets the same layout
    let t = seed >>> 0;
    return () => { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  }
  function daysLeft(date) {
    if (!date) return null;
    const [y, m, d] = date.split('-').map(Number);
    const now = new Date();
    return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  }
  function wrap(ctx, text, maxW) {
    const words = text.split(/\s+/), lines = [];
    let line = '';
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    }
    if (line) lines.push(line);
    return lines;
  }
  function alpha(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const ease = (x) => 1 - Math.pow(1 - clamp01(x), 3);
  const back = (x) => { x = clamp01(x); const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

  // ---------- Shapes ----------
  function heart(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.3);
    ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
    ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
    ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
    ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
    ctx.fill();
  }
  function petal(ctx, x, y, s, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.35, s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function star(ctx, x, y, r) {
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, rr = k % 2 ? r * 0.35 : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill();
  }
  function flower(ctx, x, y, r, n, color, center, rot) {
    ctx.fillStyle = color;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rot;
      petal(ctx, x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, a + Math.PI / 2);
    }
    ctx.fillStyle = center; ctx.beginPath(); ctx.arc(x, y, r * 0.28, 0, Math.PI * 2); ctx.fill();
  }
  function mandala(ctx, x, y, r, color, rings, turn) {
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 3;
    for (let i = 1; i <= rings; i++) {
      const rr = (r * i) / rings, n = 8 + i * 4, spin = turn * (i % 2 ? 1 : -1);
      ctx.globalAlpha = 0.18 + 0.1 * (i % 2);
      ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.stroke();
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + i * 0.3 + spin;
        if (i % 2) { ctx.beginPath(); ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, 6 + i, 0, Math.PI * 2); ctx.fill(); }
        else petal(ctx, x + Math.cos(a) * (rr - 18), y + Math.sin(a) * (rr - 18), 20 + i * 2, a + Math.PI / 2);
      }
    }
    ctx.restore();
  }

  // Where each line sits (baselines). All inside y 280-1680, the part of a
  // WhatsApp/Instagram status that the name bar and reply box don't cover.
  const L = { eyebrow: 370, names: 520, number: 1010, under: 1110, date: 1200, orn: 1270, quote: 1380, footer: 1665 };
  // 1 = free to draw decorations here, 0 = keep clear (the column of words).
  function textClear(x, y) {
    const dx = Math.abs(x - W / 2), inBand = y > 260 && y < 1700;
    if (!inBand) return 1;
    return Math.min(1, Math.max(0, (dx - 330) / 90));
  }

  // ---------- Prepare one design ----------
  function prepare() {
    const day = Quotes.dayNumber();
    const idx = (((day + offset) % THEMES.length) + THEMES.length) % THEMES.length;
    const t = THEMES[idx];
    const rand = rng(day * 31 + offset * 7 + 1);
    const left = daysLeft(settings.weddingDate);
    const bride = firstName(settings.brideName) || 'Her';
    const groom = firstName(settings.groomName);

    // Background drawn once into its own canvas.
    const bg = document.createElement('canvas');
    bg.width = W; bg.height = H;
    const b = bg.getContext('2d');
    const g = b.createLinearGradient(0, 0, W * 0.4, H);
    g.addColorStop(0, t.bg[0]); g.addColorStop(1, t.bg[1]);
    b.fillStyle = g; b.fillRect(0, 0, W, H);
    const glow = b.createRadialGradient(W / 2, 900, 50, W / 2, 900, 700);
    glow.addColorStop(0, alpha('#ffffff', 0.22)); glow.addColorStop(1, alpha('#ffffff', 0));
    b.fillStyle = glow; b.fillRect(0, 0, W, H);

    // Floating decorations.
    const parts = [];
    const n = t.deco === 'marigold' ? 16 : 30 + Math.floor(rand() * 12);
    for (let k = 0; k < n; k++) {
      const x = rand() * W, y = rand() * H;
      if (t.deco !== 'marigold' && Math.abs(x - W / 2) < 300 && y > 600 && y < 1250 && rand() > 0.2) continue;
      parts.push({
        x, y, s: 12 + rand() * 34, rot: rand() * 6, a: 0.25 + rand() * 0.5,
        color: t.deco === 'leaves' ? alpha(t.soft, 0.6) : t.deco === 'marigold' ? alpha(t.soft, 0.3 + rand() * 0.3) : rand() > 0.5 ? t.soft : t.ink,
        speed: 25 + rand() * 45, sway: 0.5 + rand(), phase: rand() * 6, spin: (rand() - 0.5) * 1.2,
      });
    }

    let big, under;
    if (left > 1) { big = left; under = 'days to go'; }
    else if (left === 1) { big = 1; under = 'day to go · tomorrow!'; }
    else if (left === 0) { big = 'Today'; under = 'is the day 💍'; }
    else { big = -left; under = -left === 1 ? 'day of forever' : 'days of forever'; }

    card = {
      t, bg, parts, rings: 4 + Math.floor(rand() * 3), bride,
      names: groom ? `${bride} & ${groom}` : bride,
      eyebrow: left > 0 ? 'COUNTDOWN TO FOREVER' : left === 0 ? 'THE BIG DAY' : 'HAPPILY MARRIED',
      big, under, date: formatDate(settings.weddingDate).toUpperCase(),
      quote: `“${Quotes.ofDay(settings, 20)}”`,
    };
    info.textContent = `Today's design: ${t.name} · tap the card to replay`;
  }

  // ---------- Draw one frame (time in seconds; Infinity = the finished still) ----------
  function frame(ctx, time) {
    const c = card, t = c.t, still = !isFinite(time);
    const at = (s, d = 0.7) => (still ? 1 : ease((time - s) / d));
    const amb = still ? 0 : time; // ambient motion clock

    ctx.drawImage(c.bg, 0, 0);

    // Decorations
    ctx.save();
    if (t.deco === 'mandala') {
      mandala(ctx, W / 2, 880, 620 * (0.85 + 0.15 * at(0, 1.6)), t.soft, c.rings, amb * 0.06);
      mandala(ctx, -60, H + 40, 380, t.soft, c.rings, -amb * 0.08);
      mandala(ctx, W + 60, -40, 380, t.soft, c.rings, amb * 0.08);
    }
    if (t.deco === 'marigold') {
      // Garlands that drop in, then sway.
      const drop = (1 - at(0, 1.2)) * -160;
      for (const yy of [72, H - 72]) for (let x = -20, k = 0; x < W + 40; x += 92, k++) {
        const sway = Math.sin(amb * 1.4 + k * 0.6) * 5;
        flower(ctx, x + (yy > H / 2 ? 46 : 0), yy + Math.sin(x / 90) * 10 + sway + (yy < H / 2 ? drop : -drop), 44, 12,
          alpha(t.soft, 0.85), alpha(t.ink, 0.5), amb * 0.3 * (k % 2 ? 1 : -1));
      }
    }
    if (t.deco !== 'mandala') {
      const show = at(0.1, 1.2);
      for (const p of c.parts) {
        const y = ((p.y + p.speed * amb) % (H + 120)) - 60;
        const x = p.x + Math.sin(amb * p.sway + p.phase) * 22;
        const rot = p.rot + amb * p.spin;
        const px = t.deco === 'stars' ? p.x : x, py = t.deco === 'stars' ? p.y : y;
        const clear = textClear(px, py);
        if (clear <= 0.02) continue;
        ctx.globalAlpha = p.a * show * clear * (t.deco === 'stars' ? 0.55 + 0.45 * Math.sin(amb * 2.4 + p.phase) : 1);
        ctx.fillStyle = p.color;
        if (t.deco === 'hearts') heart(ctx, x, y, p.s * 1.4);
        else if (t.deco === 'stars') star(ctx, p.x, p.y, p.s * 0.6 * (0.85 + 0.15 * Math.sin(amb * 3 + p.phase))); // stars twinkle in place
        else if (t.deco === 'leaves') petal(ctx, x, y, p.s * 1.3, rot);
        else petal(ctx, x, y, p.s * (t.deco === 'marigold' ? 0.5 : 1), rot);
      }
    }
    ctx.restore();

    // Frame draws itself around the card.
    const f = at(0, 1.4);
    ctx.save();
    ctx.strokeStyle = alpha(t.soft, 0.8);
    const fy = t.deco === 'marigold' ? 165 : 60; // inside the garlands
    const per1 = 2 * (W - 120 + H - 2 * fy), per2 = 2 * (W - 156 + H - 2 * fy - 36);
    ctx.lineWidth = 3; ctx.setLineDash([per1 * f, per1]); ctx.strokeRect(60, fy, W - 120, H - 2 * fy);
    ctx.lineWidth = 1.5; ctx.setLineDash([per2 * f, per2]); ctx.strokeRect(78, fy + 18, W - 156, H - 2 * fy - 36);
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const rise = (p) => (1 - p) * 40;

    // Eyebrow
    let p = at(0.3);
    ctx.globalAlpha = p; ctx.fillStyle = t.soft; ctx.font = '500 34px "Poppins"';
    ctx.letterSpacing = `${12 + (1 - p) * 20}px`;
    ctx.fillText(c.eyebrow, W / 2, L.eyebrow + rise(p));
    ctx.letterSpacing = '0px';

    // Names, with a gold shimmer passing over them every few seconds
    p = at(0.6, 0.9);
    ctx.globalAlpha = p;
    let size = 120;
    ctx.font = `${size}px "Great Vibes"`;
    while (ctx.measureText(c.names).width > W - 220 && size > 60) { size -= 6; ctx.font = `${size}px "Great Vibes"`; }
    const nw = ctx.measureText(c.names).width;
    let fill = t.ink;
    if (!still && time > 2) {
      const pos = ((time - 2) % 3.2) / 3.2; // 0..1 sweep
      const gx = W / 2 - nw / 2 - 200 + (nw + 400) * pos;
      const sg = ctx.createLinearGradient(gx - 160, 0, gx + 160, 0);
      sg.addColorStop(0, t.ink); sg.addColorStop(0.5, '#fffaf0'); sg.addColorStop(1, t.ink);
      fill = sg;
    }
    ctx.fillStyle = fill;
    ctx.fillText(c.names, W / 2, L.names + rise(p));

    // The number: counts up with a little pop, then breathes like a heartbeat
    p = still ? 1 : clamp01((time - 0.9) / 1.4);
    const isWord = typeof c.big === 'string';
    const shown = isWord ? c.big : String(Math.round(c.big * ease(p)));
    const pop = still ? 1 : back((time - 0.9) / 0.8) * (1 + 0.025 * Math.sin(Math.max(0, time - 2.4) * 2.6));
    ctx.save();
    // This font draws some digits (3, 4, 5, 7, 9) hanging below the line, so
    // measure the real shape and centre it in the space between the names and
    // "days to go", making it smaller if it would not fit.
    const top = L.names + 90, bottom = L.under - 80;
    let fs = isWord || String(c.big).length > 3 ? 230 : 380, asc = 0, desc = 0;
    for (;;) {
      ctx.font = `600 ${fs}px "Cormorant Garamond"`;
      const m = ctx.measureText(String(c.big));
      asc = m.actualBoundingBoxAscent; desc = m.actualBoundingBoxDescent;
      if (asc + desc <= bottom - top || fs <= 140) break;
      fs -= 20;
    }
    const mid = (top + bottom) / 2, ny = mid + (asc - desc) / 2;
    ctx.translate(W / 2, mid); ctx.scale(pop, pop); ctx.translate(-W / 2, -mid);
    ctx.globalAlpha = still ? 1 : clamp01((time - 0.9) / 0.3);
    ctx.fillStyle = t.ink;
    ctx.shadowColor = alpha('#000000', 0.18); ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
    ctx.fillText(shown, W / 2, ny);
    ctx.restore();

    // "days to go"
    p = at(1.8);
    ctx.globalAlpha = p; ctx.fillStyle = t.text; ctx.font = 'italic 500 70px "Cormorant Garamond"';
    ctx.fillText(c.under, W / 2, L.under + rise(p));

    // Date and ornament
    p = at(2.1);
    ctx.globalAlpha = p; ctx.fillStyle = t.soft; ctx.font = '500 36px "Poppins"';
    ctx.letterSpacing = '6px';
    ctx.fillText(c.date, W / 2, L.date + rise(p));
    ctx.letterSpacing = '0px';
    ctx.fillText('✦  ✦  ✦', W / 2, L.orn + rise(p));

    // Today's quote, line by line
    // (smaller letters for a long quote, so it never runs into the footer)
    let qs = 58, lines;
    for (;;) {
      ctx.font = `italic 500 ${qs}px "Cormorant Garamond"`;
      lines = wrap(ctx, c.quote, W - 300);
      if (lines.length <= 3 || qs <= 44) break;
      qs -= 4;
    }
    ctx.fillStyle = t.text;
    lines.slice(0, 4).forEach((l, k) => {
      const q = at(2.5 + k * 0.3, 0.8);
      ctx.globalAlpha = q;
      ctx.fillText(l, W / 2, L.quote + k * qs * 1.28 + rise(q) * 0.6);
    });

    // Footer with a beating heart
    p = at(3.6);
    ctx.globalAlpha = p * 0.95; ctx.fillStyle = t.soft; ctx.font = '500 36px "Poppins"';
    const label = `for ${c.bride}, with love`;
    const lw = ctx.measureText(label).width;
    ctx.fillText(label, W / 2 + 26, L.footer);
    const hb = still ? 1 : 1 + 0.18 * Math.max(0, Math.sin(amb * 5)) ** 8;
    ctx.save(); ctx.translate(W / 2 - lw / 2 - 8, L.footer - 26); ctx.scale(hb, hb); heart(ctx, 0, 0, 34); ctx.restore();
    ctx.restore();
  }

  // ---------- Playback ----------
  function play() {
    cancelAnimationFrame(raf);
    start = performance.now();
    const ctx = canvas.getContext('2d');
    const tick = (now) => {
      if (!root || root.classList.contains('hidden')) return;
      frame(ctx, (now - start) / 1000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  async function redesign() {
    setReady(null);
    await fontsReady;
    prepare();
    play();
  }
  let fontsReady = Promise.resolve();
  function loadFonts() {
    fontsReady = Promise.all(['600 200px "Cormorant Garamond"', 'italic 500 60px "Cormorant Garamond"', '100px "Great Vibes"', '30px "Poppins"', '500 40px "Poppins"']
      .map((f) => document.fonts.load(f).catch(() => {})));
    return fontsReady;
  }

  // ---------- Sheet ----------
  let videoBtn, imageBtn, saveBtn;
  function build() {
    canvas = el('canvas', { width: W, height: H, class: 'cd-canvas', title: 'Tap to replay', onclick: () => !recording && play() });
    info = el('div', { class: 'muted small cd-info' });
    videoBtn = el('button', { type: 'button', class: 'btn', onclick: () => shareVideo(false) }, '🎬 Share video');
    imageBtn = el('button', { type: 'button', class: 'btn ghost', onclick: () => shareImage(false) }, '🖼️ Share image');
    saveBtn = el('div', { class: 'cd-save small' },
      'Save: ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); shareVideo(true); } }, 'video'), ' · ',
      el('a', { href: '#', onclick: (e) => { e.preventDefault(); shareImage(true); } }, 'image'));
    root = el('div', { class: 'cd-wrap hidden', role: 'dialog', 'aria-label': 'Countdown card', onclick: (e) => e.target === root && close() },
      el('div', { class: 'cd-sheet' },
        el('button', { type: 'button', class: 'sheet-close', 'aria-label': 'Close', onclick: () => close() }, '×'),
        el('h2', {}, "Today's countdown card"),
        el('p', { class: 'muted small' }, 'A new design every day. Share it as a moving video or a picture on your WhatsApp or Instagram status.'),
        el('div', { class: 'cd-stage' },
          el('button', { type: 'button', class: 'cd-arrow', 'aria-label': 'Another design', onclick: () => { if (!recording) { offset--; redesign(); } } }, '‹'),
          canvas,
          el('button', { type: 'button', class: 'cd-arrow', 'aria-label': 'Another design', onclick: () => { if (!recording) { offset++; redesign(); } } }, '›')),
        info,
        el('div', { class: 'row cd-actions' }, videoBtn, imageBtn),
        saveBtn));
    document.body.append(root);
    document.addEventListener('keydown', (e) => e.key === 'Escape' && !root.classList.contains('hidden') && close());
  }

  const baseName = () => `countdown-${firstName(settings.brideName) || 'wedding'}-${new Date().toLocaleDateString('en-CA')}`.toLowerCase();

  async function deliver(file, save) {
    if (!save && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Countdown' }); return; } catch (err) { if (err.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(file);
    const a = el('a', { href: url, download: file.name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    if (!save) info.textContent = window.isSecureContext
      ? 'Saved! Open WhatsApp or Instagram and add it to your status.'
      : 'Saved! (The share sheet only works when the site is on https.) Open WhatsApp or Instagram and add it from your gallery.';
  }

  async function shareImage(save) {
    const still = document.createElement('canvas');
    still.width = W; still.height = H;
    frame(still.getContext('2d'), Infinity);
    const blob = await new Promise((r) => still.toBlob(r, 'image/png'));
    deliver(new File([blob], `${baseName()}.png`, { type: 'image/png' }), save);
  }

  // Records the animation straight off the canvas (MP4 where the browser can, else WebM).
  // Browsers only let a page open the share sheet right after a tap, and the
  // video takes 8 seconds to record. So: first tap records, second tap shares.
  function setReady(file) {
    readyVideo = file;
    if (videoBtn) videoBtn.textContent = file ? '📤 Share video now' : '🎬 Share video';
    if (videoBtn) videoBtn.classList.toggle('ready', !!file);
  }
  async function shareVideo(save) {
    if (recording) return;
    if (readyVideo) return deliver(readyVideo, save);
    const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
      .find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    if (!type || !canvas.captureStream) { info.textContent = "This browser can't make videos. Use Share image instead."; return; }
    recording = true;
    [videoBtn, imageBtn].forEach((b) => (b.disabled = true));
    const chunks = [];
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 6_000_000 });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise((r) => (rec.onstop = r));
    play();
    rec.start(250);
    const t0 = performance.now();
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil(VIDEO_SECONDS - (performance.now() - t0) / 1000));
      info.textContent = `🎬 Making your video… ${left}s`;
    }, 200);
    await new Promise((r) => setTimeout(r, VIDEO_SECONDS * 1000));
    rec.stop();
    await done;
    clearInterval(timer);
    recording = false;
    [videoBtn, imageBtn].forEach((b) => (b.disabled = false));
    const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm';
    const blob = new Blob(chunks, { type: type.split(';')[0] });
    const file = new File([blob], `${baseName()}.${ext}`, { type: blob.type });
    setReady(file);
    if (save) deliver(file, true);
    else info.textContent = `✅ Video ready (${Math.max(1, Math.round(blob.size / 1024 / 1024))} MB). Tap "Share video now".`;
    play();
  }

  async function open(s) {
    settings = s;
    if (!settings.weddingDate) return;
    if (!root) build();
    offset = 0;
    if (root.classList.contains('hidden')) pushOverlay(hide);
    root.classList.remove('hidden');
    document.body.classList.add('no-scroll');
    requestAnimationFrame(() => root.classList.add('open'));
    await loadFonts();
    redesign();
  }
  function close() { if (root && !root.classList.contains('hidden') && !recording) closeOverlay(hide); }
  function hide() {
    cancelAnimationFrame(raf);
    root.classList.remove('open');
    setTimeout(() => root.classList.add('hidden'), 250);
    if (!document.querySelector('.studio.open, .sheet-wrap:not(.hidden), .gallery:not(.hidden)')) document.body.classList.remove('no-scroll');
  }

  return { open, daysLeft };
})();
