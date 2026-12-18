// The holiday snow (Snow.astro): a fine, dusty snowfall across the top of the
// page, settling as a thin dusting along the covers' top edges, which a sweep
// of the cursor (a finger on phones) brushes off.
//
// Built to cost next to nothing:
//  - Each cover's dusting is its own small canvas inside the card, so it moves,
//    lifts and scales with the card for free (nothing is measured per frame),
//    and it only redraws when the snow on it changes (a few times a second
//    while it builds, then not at all).
//  - The falling snow is pre-drawn sheets of specks slid down by CSS
//    animations (moved on the GPU, no script per frame); brushed-off dust is
//    drawn only while there is some.
// The dusting follows the cover's real outline: its clip-path (the smoothed
// squircle) is rasterised once to read the edge's height at every pixel.
//
// Nothing at all for reduced motion. Dec 12 to Jan 2 by the visitor's date once
// SEASONAL is on; ?snow=1 shows it any day, ?snow=0 hides it.

// Off while it's being tried out (only ?snow=1 shows it); true turns it on for everyone in season.
const SEASONAL = false;
const inSeason = (d: Date) => SEASONAL && ((d.getMonth() === 11 && d.getDate() >= 12) || (d.getMonth() === 0 && d.getDate() <= 2));

const PAD = 14;            // room above the dusting on its canvas, px (card units)
const FILL_SECONDS = 50;   // about how long a dusting takes to build

interface Puff { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number }
interface Dust {
  card: HTMLElement; cover: HTMLElement; cv: HTMLCanvasElement; g: CanvasRenderingContext2D;
  w: number; h: number; scale: number;
  edge: Float32Array;     // the cover's top edge, px down from its top, per px column
  room: Float32Array;     // how deep snow can lie there (none where the edge turns steep)
  depth: Float32Array;    // the snow, per px column
  rough: Float32Array;    // a fixed, fine unevenness to its top
  seen: boolean; dirty: boolean;
}

export function mountSnow(fall: HTMLElement | null, puffCv: HTMLCanvasElement | null) {
  if (!fall || !puffCv) return;
  const force = new URLSearchParams(location.search).get('snow');
  if (force === '0' || (force !== '1' && !inSeason(new Date()))) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const puffCtx = puffCv.getContext('2d');
  if (!puffCtx) return;

  const root = document.documentElement;
  const phone = root.classList.contains('mobile');
  const DEPTH = phone ? 3.2 : 4.5;   // deepest the dusting gets, px

  // Colours (tokens.css), refreshed with the theme.
  let col = { fall: '#fff', snow: '#fff', grain: '#dde6f1', shadow: 'rgba(0,0,0,0.15)' };
  const recolor = () => {
    const s = getComputedStyle(root), v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
    col = { fall: v('--color-snow', '#fff'), snow: v('--color-snow-cap', '#fff'), grain: v('--color-snow-shade', '#dde6f1'), shadow: v('--color-snow-shadow', 'rgba(0,0,0,0.15)') };
    for (const d of dusts) d.dirty = true;
  };

  // ---- The dusting on each cover ------------------------------------------
  const dusts: Dust[] = [];
  const dpr = () => Math.min(devicePixelRatio || 1, 2);
  // The cover's top edge from its clip-path (or its border radius, before the
  // clip is set): the first covered row in each column, to a fraction of a px.
  const readEdge = (d: Dust) => {
    const { w } = d, r = Math.min(parseFloat(getComputedStyle(d.cover).borderTopLeftRadius) || 0, w / 2);
    const deep = Math.ceil(Math.max(r, 4)) + 2;
    const off = document.createElement('canvas'); off.width = w; off.height = deep;
    const o = off.getContext('2d', { willReadFrequently: true })!;
    const clip = d.cover.style.clipPath.match(/path\("(.+)"\)/);
    o.beginPath();
    if (clip) o.fill(new Path2D(clip[1]));
    else { o.roundRect(0, 0, w, deep + r, r); o.fill(); }
    const px = o.getImageData(0, 0, w, deep).data;
    d.edge = new Float32Array(w); d.room = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let y = 0, cover = 0;
      for (; y < deep; y++) { cover = px[(y * w + x) * 4 + 3] / 255; if (cover > 0) break; }
      d.edge[x] = y >= deep ? deep : y + 1 - cover;
    }
    for (let x = 0; x < w; x++) {
      const slope = Math.abs((d.edge[Math.min(w - 1, x + 1)] - d.edge[Math.max(0, x - 1)]) / 2);
      d.room[x] = DEPTH * Math.max(0, 1 - slope * 1.6) ** 2;   // flat: full depth; steeper than about 30°: none
    }
  };
  const sizeDust = (d: Dust) => {
    const w = Math.round(d.card.offsetWidth);
    if (!w) return;
    const h = Math.ceil(PAD + DEPTH + Math.max(8, (parseFloat(getComputedStyle(d.cover).borderTopLeftRadius) || 0) * 0.6));
    if (w !== d.w || !d.edge.length) {
      const old = d.depth;
      d.w = w; d.h = h; readEdge(d);
      d.depth = new Float32Array(w); d.rough = new Float32Array(w);
      for (let x = 0; x < w; x++) { d.depth[x] = old.length ? old[Math.min(old.length - 1, Math.round(x * old.length / w))] : 0; d.rough[x] = Math.random(); }
      for (let k = 0; k < 3; k++) for (let x = 1; x < w - 1; x++) d.rough[x] = (d.rough[x - 1] + d.rough[x] + d.rough[x + 1]) / 3;   // soft, not spiky
    }
    // Sharp at the size the card is shown (it's scaled with a transform).
    d.scale = Math.max(1, d.card.getBoundingClientRect().width / w) * dpr();
    d.cv.width = Math.round(w * d.scale); d.cv.height = Math.round(h * d.scale);
    d.cv.style.width = `${w}px`; d.cv.style.height = `${h}px`; d.cv.style.top = `${-PAD - DEPTH}px`;
    d.dirty = true;
  };
  const drawDust = (d: Dust) => {
    d.dirty = false;
    const { g, w, h, depth, room, edge, rough } = d, top = PAD + DEPTH;
    g.setTransform(d.scale, 0, 0, d.scale, 0, 0);
    g.clearRect(0, 0, w, h);
    // The powder, column by column (1px wide): dense and bright through its
    // body, thinning to loose grains at its top.
    for (let x = 0; x < w; x++) {
      const s = Math.min(depth[x], room[x]);
      if (s < 0.15) continue;
      const base = top + edge[x];
      const t = base - s - (rough[x] - 0.5) * Math.min(1.2, s * 0.4);
      // Its top half-pixel soft (powder thins out), the body solid.
      g.globalAlpha = 0.45; g.fillStyle = col.snow; g.fillRect(x, t - 0.5, 1, 0.5);
      g.globalAlpha = Math.min(1, 0.5 + s * 0.25); g.fillRect(x, t, 1, base - t);
      if (s > 1.2) { g.globalAlpha = 0.45; g.fillStyle = col.grain; g.fillRect(x, base - Math.min(1.4, s * 0.35), 1, Math.min(1.4, s * 0.35)); }   // its shaded underside
    }
    // A hair of shadow along its top so it reads on the light page.
    g.globalAlpha = 1; g.strokeStyle = col.shadow; g.lineWidth = 0.6; g.beginPath();
    let on = false;
    for (let x = 0; x < w; x++) {
      const s = Math.min(depth[x], room[x]);
      if (s < 0.6) { on = false; continue; }
      const y = top + edge[x] - s - 0.3;
      if (on) g.lineTo(x, y); else { g.moveTo(x, y); on = true; }
    }
    g.stroke();
  };
  const addDust = (card: HTMLElement) => {
    const cover = card.querySelector<HTMLElement>('.cover');
    if (!cover) return;
    const cv = document.createElement('canvas');
    cv.className = 'snow-dust'; cv.setAttribute('aria-hidden', 'true');
    cover.after(cv);
    const d: Dust = { card, cover, cv, g: cv.getContext('2d')!, w: 0, h: 0, scale: 1, edge: new Float32Array(0), room: new Float32Array(0), depth: new Float32Array(0), rough: new Float32Array(0), seen: false, dirty: true };
    dusts.push(d);
    sizeDust(d);
  };
  let cards = [...document.querySelectorAll<HTMLElement>('.stage .card')];
  // Phones: the snow is the top of the page, so only the first row of covers.
  if (phone) { const t0 = Math.min(...cards.map((c) => c.offsetTop)); cards = cards.filter((c) => c.offsetTop < t0 + 40); }
  const watch = new IntersectionObserver((es) => { for (const e of es) { const d = dusts.find((q) => q.card === e.target); if (d) d.seen = e.isIntersecting; } });

  // Building up: a few grains on each cover in view, several times a second.
  const settle = (d: Dust, a: number, b: number) => {
    const { depth } = d;
    for (let x = Math.max(1, a); x < Math.min(d.w - 1, b); x++) {
      const diff = depth[x] - depth[x + 1];
      if (Math.abs(diff) > 0.35) { const m = (Math.abs(diff) - 0.35) / 2 * Math.sign(diff); depth[x] -= m; depth[x + 1] += m; }
    }
  };
  const grow = (dt: number) => {
    for (const d of dusts) {
      if (!d.seen || !d.w) continue;
      const grains = Math.round(d.w * dt / FILL_SECONDS * 6);
      let added = false;
      for (let k = 0; k < grains; k++) {
        const x = Math.floor(Math.random() * d.w);
        if (d.depth[x] >= d.room[x]) continue;
        added = true;
        const add = DEPTH / 6 * (0.5 + Math.random());
        d.depth[x] += add * 0.5;
        if (x > 0) d.depth[x - 1] += add * 0.25;
        if (x < d.w - 1) d.depth[x + 1] += add * 0.25;
      }
      if (!added) continue;   // full: nothing to redraw
      settle(d, 0, d.w);
      d.dirty = true;
    }
  };

  // ---- Brushing it off ----------------------------------------------------
  let last: { x: number; y: number; t: number } | null = null;
  const brush = (cx: number, cy: number, t: number) => {
    const vx = last ? (cx - last.x) / Math.max(1, t - last.t) * 1000 : 0;
    const speed = last ? Math.hypot(cx - last.x, cy - last.y) / Math.max(1, t - last.t) * 1000 : 0;
    last = { x: cx, y: cy, t };
    if (speed < 40) return;
    for (const d of dusts) {
      if (!d.seen || !d.w) continue;
      const r = d.cv.getBoundingClientRect();
      if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom + 12) continue;
      const k = d.w / r.width, lx = (cx - r.left) * k, ly = (cy - r.top) * k;
      const x0 = Math.round(lx), reach = phone ? 14 : 16;
      if (x0 < 0 || x0 >= d.w || ly < PAD - 6) continue;
      let got = 0;
      const frac = Math.min(0.95, 0.25 + speed / 1500);
      for (let x = Math.max(0, x0 - reach); x < Math.min(d.w, x0 + reach); x++) {
        const fall = 1 - Math.abs(x - x0) / reach, dh = d.depth[x] * frac * fall;
        d.depth[x] -= dh; got += dh;
      }
      // A little pushed ahead; the rest puffs off as dust.
      const ahead = x0 + Math.sign(vx) * (reach + 4);
      if (Math.abs(vx) > 200 && ahead > 2 && ahead < d.w - 3) for (let j = -3; j <= 3; j++) d.depth[ahead + j] += got * 0.3 / 7;
      settle(d, x0 - reach - 8, x0 + reach + 8);
      d.dirty = true;
      if (got > 0.5) puff(cx, r.top + (PAD + DEPTH + d.edge[Math.min(d.w - 1, x0)]) / k, Math.min(18, Math.ceil(got / 1.5)), vx * 0.25);
    }
  };
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') brush(e.clientX, e.clientY, e.timeStamp); }, { passive: true });
  addEventListener('touchstart', () => { last = null; }, { passive: true });
  addEventListener('touchmove', (e) => { const q = e.touches[0]; if (q) brush(q.clientX, q.clientY, e.timeStamp); }, { passive: true });

  // ---- The falling snow -----------------------------------------------------
  // Three sheets of specks (far, middle, near), each a small pre-drawn tile
  // repeated and slid down by a CSS animation: the browser moves them on the
  // GPU, with no script or redrawing per frame.
  const LAYERS = [
    { tile: 220, n: 30, r: [0.3, 0.55], a: [0.25, 0.45], speed: 11, sway: 4 },
    { tile: 300, n: 16, r: [0.55, 0.85], a: [0.4, 0.65], speed: 19, sway: 7 },
    { tile: 380, n: 7, r: [0.85, 1.25], a: [0.55, 0.8], speed: 30, sway: 10 },
  ];
  const sheets = LAYERS.map((l) => {
    const sway = document.createElement('div'); sway.className = 'snow-sway';
    sway.style.setProperty('--sway', `${l.sway}px`); sway.style.animationDuration = `${5 + l.sway * 0.6}s`;
    const sheet = document.createElement('div'); sheet.className = 'snow-sheet';
    sheet.style.setProperty('--tile', `${l.tile}px`); sheet.style.animationDuration = `${l.tile / l.speed}s`;
    sway.appendChild(sheet); fall.appendChild(sway);
    return { l, sheet };
  });
  const paintSheets = () => {
    for (const { l, sheet } of sheets) {
      const k = 2, c = document.createElement('canvas'); c.width = c.height = l.tile * k;
      const g = c.getContext('2d')!; g.scale(k, k); g.fillStyle = col.fall;
      for (let i = 0; i < l.n; i++) {
        const r = l.r[0] + Math.random() * (l.r[1] - l.r[0]);
        g.globalAlpha = l.a[0] + Math.random() * (l.a[1] - l.a[0]);
        g.beginPath(); g.arc(Math.random() * l.tile, Math.random() * l.tile, r, 0, Math.PI * 2); g.fill();
      }
      sheet.style.backgroundImage = `url(${c.toDataURL()})`;
    }
  };
  const sizeFall = () => {   // down to just past the first covers' tops
    const tops = dusts.map((d) => d.card.getBoundingClientRect().top + (phone ? scrollY : 0)).filter((t) => t > 0);
    const h = Math.round((tops.length ? Math.min(...tops) : 240) + 24);
    fall.style.height = `${h}px`;
    puffCv.style.height = `${h + 40}px`;
    puffCv.width = Math.round(puffCv.clientWidth * dpr()); puffCv.height = Math.round((h + 40) * dpr());
  };

  // ---- Brushed-off dust: drawn only while there is some ---------------------
  const puffs: Puff[] = [];
  let puffRaf = 0, puffT = 0;
  const puff = (cx: number, cy: number, n: number, vx: number) => {
    const o = puffCv.getBoundingClientRect();
    for (let k = 0; k < n && puffs.length < 300; k++) {
      const max = 0.6 + Math.random() * 0.7;
      puffs.push({ x: cx - o.left + (Math.random() - 0.5) * 8, y: cy - o.top - Math.random() * 3, vx: vx + (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 70, life: max, max, r: 0.4 + Math.random() * 0.8 });
    }
    if (!puffRaf) { puffT = 0; puffRaf = requestAnimationFrame(drawPuffs); }
  };
  const drawPuffs = (t: number) => {
    const dt = Math.min(0.05, puffT ? (t - puffT) / 1000 : 0); puffT = t;
    const g = puffCtx, k = dpr();
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, puffCv.width, puffCv.height);
    g.fillStyle = col.snow;
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.vx *= 1 - 3 * dt; p.vy = p.vy * (1 - 2 * dt) + 160 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.life <= 0) { puffs.splice(i, 1); continue; }
      g.globalAlpha = 0.8 * p.life / p.max;
      g.fillRect(p.x, p.y, p.r * 2, p.r * 2);
    }
    g.globalAlpha = 1;
    puffRaf = puffs.length ? requestAnimationFrame(drawPuffs) : 0;
  };

  // ---- Running it -----------------------------------------------------------
  // The dusting builds on a slow timer (not every frame), only while the tab
  // is in front, and redraws only the covers whose snow changed.
  let timer = 0, lastTick = 0;
  const tick = () => {
    const now = performance.now(), dt = Math.min(0.5, (now - lastTick) / 1000); lastTick = now;
    grow(dt);
    for (const d of dusts) if (d.dirty && d.seen) drawDust(d);
  };
  const run = () => { if (!timer && !document.hidden) { lastTick = performance.now(); timer = window.setInterval(tick, 150); } };
  const stop = () => { clearInterval(timer); timer = 0; };
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : run()));
  // Brushing redraws straight away (between ticks).
  addEventListener('pointermove', () => { for (const d of dusts) if (d.dirty && d.seen) drawDust(d); }, { passive: true });
  addEventListener('touchmove', () => { for (const d of dusts) if (d.dirty && d.seen) drawDust(d); }, { passive: true });
  let resizeT = 0;
  addEventListener('resize', () => { clearTimeout(resizeT); resizeT = window.setTimeout(() => { for (const d of dusts) sizeDust(d); sizeFall(); }, 150); });
  const retheme = () => { recolor(); paintSheets(); };
  new MutationObserver(retheme).observe(root, { attributes: true, attributeFilter: ['data-scheme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', retheme);

  // In after the covers have slid in, so it never competes with the entrance.
  let started = false;
  const start = () => {
    if (started) return; started = true;
    recolor();
    for (const c of cards) addDust(c);
    for (const d of dusts) watch.observe(d.card);
    // The falling snow goes behind the covers: into the row's stage, under its cards.
    const stage = document.querySelector('.stage');
    if (stage) stage.prepend(fall);
    fall.hidden = false; puffCv.hidden = false;
    paintSheets(); sizeFall();
    run();
    requestAnimationFrame(() => root.classList.add('snow-on'));
  };
  addEventListener('work:entered', start, { once: true });
  setTimeout(start, 4000);
}
