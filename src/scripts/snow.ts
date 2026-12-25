// The holiday snow (Snow.astro): a fine, dusty snowfall across the top of the
// page, settling as a thin dusting along the covers' top edges, which a sweep
// of the cursor (a finger on phones) brushes off.
//
// Built to cost next to nothing:
//  - Each surface's dusting (the covers, the avatar, the view buttons) is its
//    own small canvas inside it, so it moves, lifts and scales with it for free (nothing is measured per frame),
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
const SEASONAL = true;
const inSeason = (d: Date) => SEASONAL && ((d.getMonth() === 11 && d.getDate() >= 12) || (d.getMonth() === 0 && d.getDate() <= 2));

const PAD = 14;            // room above the dusting on its canvas, px (card units)
const FILL_SECONDS = 18;   // about how long a dusting takes to build
const ICE_AFTER = 10;      // seconds of snow on a cover before icicles start
const ICE_GAP = 100;       // about one icicle per this many px of flat underside (screen px)

interface Puff { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; len?: number; spin?: number; a?: number }
interface Icicle { x: number; len: number; max: number; w: number }   // x: its px; len, max, w: screen px
interface Ice {
  cv: HTMLCanvasElement; g: CanvasRenderingContext2D;
  h: number; base: number;   // the canvas's height, and where on it the cover's flat underside is (its px)
  under: Float32Array;       // the cover's bottom edge, its px up from its bottom, per column (-1: a corner)
  icicles: Icicle[]; age: number; dirty: boolean;
}
interface Dust {
  host: HTMLElement;      // what it sits on and moves with: a card, the avatar, the view buttons
  shape: HTMLElement;     // the surface inside it whose outline it follows
  onCard: boolean;
  cv: HTMLCanvasElement; g: CanvasRenderingContext2D;
  w: number; h: number; scale: number;
  k: number;              // screen px per px of the surface (cards are scaled with a transform)
  top: number;            // the surface's top on the canvas, its px
  clip: string;           // the outline the edge was read from
  edge: Float32Array;     // the surface's top edge, its px down from its top, per column
  room: Float32Array;     // how flat the edge is there, 0 to 1 (0 where it turns steep)
  cap: Float32Array;      // how deep snow can lie there, screen px
  depth: Float32Array;    // the snow, screen px, per column
  rough: Float32Array;    // a fixed, fine unevenness to its top
  seen: boolean; dirty: boolean;
  max: number;            // deepest it gets here, screen px
  phase: number[];        // where its drifts fall
  spill: number;          // 0 to 1: while tilted, it can bunch up past its usual height
  ice: Ice | null;         // icicles under it (covers only)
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
  const DEPTH = phone ? 10 : 16;   // deepest the snow piles on a cover, screen px (the avatar and buttons take less)

  // Colours (tokens.css), refreshed with the theme.
  let col = { fall: '#fff', snow: '#fff', grain: '#dde6f1', shadow: 'rgba(0,0,0,0.15)', ice: 'rgba(220,235,250,0.8)', iceEdge: 'rgba(40,70,110,0.3)', glint: '#fff' };
  const recolor = () => {
    const s = getComputedStyle(root), v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
    col = { fall: v('--color-snow', '#fff'), snow: v('--color-snow-cap', '#fff'), grain: v('--color-snow-shade', '#dde6f1'), shadow: v('--color-snow-shadow', 'rgba(0,0,0,0.15)'), ice: v('--color-ice', 'rgba(220,235,250,0.8)'), iceEdge: v('--color-ice-edge', 'rgba(40,70,110,0.3)'), glint: v('--color-ice-glint', '#fff') };
    for (const d of dusts) { d.dirty = true; if (d.ice) d.ice.dirty = true; }
  };

  // ---- The dusting on each cover ------------------------------------------
  const dusts: Dust[] = [];
  const dpr = () => Math.min(devicePixelRatio || 1, 2);
  // A surface's corner radius, roughly (enough to know how deep to look).
  const radius = (d: Dust) => {
    const r = (el: HTMLElement) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    return Math.min(Math.max(r(d.shape), r(d.host) / 0.6, 6), d.w / 2);   // (a card's own radius is its corner's 0.6)
  };
  // The surface's top edge from its clip-path (or its border radius, before
  // the clip is set): the first covered row in each column, to a fraction of a px.
  const readEdge = (d: Dust) => {
    const { w } = d, r = radius(d);
    const deep = Math.ceil(r * 1.7) + 2;   // a smoothed corner reaches past its radius
    const off = document.createElement('canvas'); off.width = w; off.height = deep;
    const o = off.getContext('2d', { willReadFrequently: true })!;
    const clip = d.clip.match(/path\("(.+)"\)/);
    o.beginPath();
    if (clip) o.fill(new Path2D(clip[1]));
    else { o.roundRect(0, 0, w, deep + r, r); o.fill(); }
    const px = o.getImageData(0, 0, w, deep).data;
    d.edge = new Float32Array(w); d.room = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let y = 0, cover = 0;
      for (; y < deep; y++) { cover = px[(y * w + x) * 4 + 3] / 255; if (cover > 0) break; }
      d.edge[x] = y >= deep ? -1 : y + 1 - cover;   // -1: no top found here (the side of a corner)
    }
    for (let x = 0; x < w; x++) {
      const a = d.edge[Math.max(0, x - 1)], b = d.edge[Math.min(w - 1, x + 1)];
      if (d.edge[x] < 0 || a < 0 || b < 0) { d.room[x] = 0; d.edge[x] = Math.max(0, d.edge[x]); continue; }
      const slope = Math.abs((b - a) / 2);
      d.room[x] = Math.max(0, 1 - slope * 1.6) ** 2;   // flat: 1; steeper than about 30°: none (scaled to depth in sizeDust)
    }
  };
  // Snow is measured in screen px, so it lies as deep on a small grid cover as
  // on a big row one; the canvas is in the surface's own px and scales with it.
  // Only the covers are scaled (row, focus, grid); the avatar and the view
  // buttons stay their size, and the avatar's flip would read as a squeeze.
  const shownScale = (d: Dust) => (d.onCard ? d.shape.getBoundingClientRect().width / (d.shape.offsetWidth || 1) : 1);
  const sizeDust = (d: Dust) => {
    const w = Math.round(d.shape.offsetWidth);
    if (!w) return;
    const clip = d.shape.style.clipPath;
    let refit = false;
    if (w !== d.w || clip !== d.clip || !d.edge.length) {
      const old = d.depth;
      d.w = w; d.clip = clip; readEdge(d); refit = true;
      d.depth = new Float32Array(w); d.rough = new Float32Array(w);
      for (let x = 0; x < w; x++) { d.depth[x] = old.length ? old[Math.min(old.length - 1, Math.round(x * old.length / w))] : 0; d.rough[x] = Math.random(); }
      for (let k = 0; k < 3; k++) for (let x = 1; x < w - 1; x++) d.rough[x] = (d.rough[x - 1] + d.rough[x] + d.rough[x + 1]) / 3;   // soft, not spiky
    }
    d.k = Math.max(0.05, shownScale(d));
    d.top = (PAD + d.max) / d.k;
    // How deep it can lie: full on the flat, rounding off toward the corners
    // like a drift (no deeper than about its distance in from where it can't lie).
    // Its ends round over like a drift's shoulder rather than a straight ramp.
    const room = d.room, cap = d.cap = new Float32Array(w), far = new Float32Array(w), R = d.max * 2.4 / d.k;
    let run = 0;
    for (let x = 0; x < w; x++) { run = room[x] > 0.05 ? run + 1 : 0; far[x] = run; }
    run = 0;
    for (let x = w - 1; x >= 0; x--) { run = room[x] > 0.05 ? run + 1 : 0; far[x] = Math.min(far[x], run); }
    for (let x = 0; x < w; x++) { const f = Math.min(1, far[x] / R); cap[x] = room[x] * d.max * (1 - (1 - f) ** 2.2); }
    // And it lies in long, low drifts, not dead level.
    const ph = d.phase;
    for (let x = 0; x < w; x++) {
      const sx = x * d.k;
      cap[x] *= 1 + 0.09 * Math.sin(sx / 47 + ph[0]) + 0.06 * Math.sin(sx / 19 + ph[1]) + 0.04 * Math.sin(sx / 113 + ph[2]);
    }
    let low = 0;
    for (let x = 0; x < w; x++) if (d.cap[x] > 0) low = Math.max(low, d.edge[x]);
    d.h = Math.ceil(d.top + low + 2);
    // Sharp at the size it's shown.
    d.scale = Math.max(0.2, d.k) * dpr();   // at the size it's shown, not the card's full size (memory)
    d.cv.width = Math.round(w * d.scale); d.cv.height = Math.round(d.h * d.scale);
    d.cv.style.width = `${w}px`; d.cv.style.height = `${d.h}px`;
    // Where the surface sits in its host, in layout px (offsets, not rects, so
    // a hover scale or the avatar's flip can't throw it off).
    let ox = 0, oy = 0;
    for (let el: HTMLElement | null = d.shape; el && el !== d.host; el = el.offsetParent as HTMLElement | null) { ox += el.offsetLeft; oy += el.offsetTop; }
    d.cv.style.left = `${ox}px`; d.cv.style.top = `${oy - d.top}px`;
    d.dirty = true;
    sizeIce(d, refit);
  };
  // ---- Icicles under the covers ------------------------------------------------
  // A few thin ones, only along the flat part of a cover's underside, growing
  // slowly once its snow has been there a while. Drawn on the same slow timer.
  const readUnder = (d: Dust, ice: Ice) => {
    const { w } = d, H = d.shape.offsetHeight, deep = Math.ceil(radius(d) * 1.7) + 2;
    const off = document.createElement('canvas'); off.width = w; off.height = deep;
    const o = off.getContext('2d', { willReadFrequently: true })!;
    const clip = d.clip.match(/path\("(.+)"\)/);
    o.translate(0, deep - H); o.beginPath();
    if (clip) o.fill(new Path2D(clip[1]));
    else { const r = radius(d); o.roundRect(0, 0, w, H, r); o.fill(); }
    const px = o.getImageData(0, 0, w, deep).data;
    ice.under = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let y = deep - 1, cover = 0;
      for (; y >= 0; y--) { cover = px[(y * w + x) * 4 + 3] / 255; if (cover > 0) break; }
      ice.under[x] = y < 0 ? -1 : deep - 1 - y + (1 - cover);
    }
    // Only where it's nearly flat: no icicles on the corners.
    const flat = new Float32Array(w).fill(-1);
    for (let x = 1; x < w - 1; x++) {
      const a = ice.under[x - 1], b = ice.under[x + 1];
      if (a >= 0 && b >= 0 && ice.under[x] >= 0 && Math.abs(b - a) / 2 < 0.12) flat[x] = ice.under[x];
    }
    ice.under = flat;
  };
  const sizeIce = (d: Dust, refit: boolean) => {
    if (!d.onCard) return;
    let ice = d.ice;
    if (!ice) {
      const cv = document.createElement('canvas');
      cv.className = 'snow-dust snow-ice'; cv.setAttribute('aria-hidden', 'true');
      d.cv.after(cv);
      ice = d.ice = { cv, g: cv.getContext('2d')!, h: 0, base: 0, under: new Float32Array(0), icicles: [], age: 0, dirty: true };
      refit = true;
    }
    if (refit) {
      readUnder(d, ice);
      // Icicles on columns that are no longer flat (the corners changed) go.
      ice.icicles = ice.icicles.filter((c) => c.x < d.w && ice!.under[Math.round(c.x)] >= 0);
    }
    let lift = 0;
    for (let x = 0; x < d.w; x++) lift = Math.max(lift, ice.under[x]);
    ice.base = Math.ceil(lift) + 1;
    ice.h = Math.ceil(ice.base + 14 / d.k);
    ice.cv.width = Math.round(d.w * d.scale); ice.cv.height = Math.round(ice.h * d.scale);
    ice.cv.style.width = `${d.w}px`; ice.cv.style.height = `${ice.h}px`;
    ice.cv.style.left = d.cv.style.left;
    ice.cv.style.top = `${parseFloat(d.cv.style.top) + d.top + d.shape.offsetHeight - ice.base}px`;
    ice.dirty = true;
  };
  const growIce = (d: Dust, dt: number) => {
    const ice = d.ice;
    if (!ice) return;
    ice.age += dt;
    if (ice.age < ICE_AFTER) return;
    // New ones now and then, spaced out, up to about one per ICE_GAP px.
    const most = Math.floor(d.w * d.k / ICE_GAP);
    if (ice.icicles.length < most && Math.random() < dt / 1.5) {
      const x = Math.random() * d.w, gap = 24 / d.k;
      if (ice.under[Math.round(x)] >= 0 && ice.icicles.every((c) => Math.abs(c.x - x) > gap))
        ice.icicles.push({ x, len: 0, max: 4 + Math.random() ** 1.5 * 10, w: 2.6 + Math.random() * 1.8 });
    }
    for (const c of ice.icicles) if (c.len < c.max) { c.len = Math.min(c.max, c.len + dt * 0.9); ice.dirty = true; }
  };
  const drawIce = (d: Dust) => {
    const ice = d.ice;
    if (!ice) return;
    ice.dirty = false;
    const { g } = ice, u = 1 / d.k;
    g.setTransform(d.scale, 0, 0, d.scale, 0, 0);
    g.clearRect(0, 0, d.w, ice.h);
    for (const c of ice.icicles) {
      if (c.len < 0.6) continue;
      const y0 = ice.base - ice.under[Math.round(c.x)] - 0.6 * u;   // tucked just under the edge
      const half = c.w / 2 * u, len = c.len * u;
      // A thin taper with a slight curve, then a glint down one side.
      g.globalAlpha = 1; g.fillStyle = col.ice;
      g.beginPath();
      g.moveTo(c.x - half, y0);
      g.quadraticCurveTo(c.x - half * 0.35, y0 + len * 0.55, c.x + 0.1 * u, y0 + len);
      g.quadraticCurveTo(c.x + half * 0.45, y0 + len * 0.5, c.x + half, y0);
      g.closePath(); g.fill();
      g.strokeStyle = col.iceEdge; g.lineWidth = 0.5 * u; g.stroke();
      // Where it hangs from: a little wider, frozen onto the edge.
      g.beginPath(); g.ellipse(c.x, y0, half * 1.5, 1.1 * u, 0, 0, Math.PI); g.fill();
      g.strokeStyle = col.glint; g.lineWidth = 0.45 * u;
      g.beginPath(); g.moveTo(c.x - half * 0.4, y0 + 0.4 * u); g.lineTo(c.x - half * 0.1, y0 + len * 0.6); g.stroke();
    }
  };
  // Brushing an icicle snaps it off; it falls.
  const snap = (d: Dust, cx: number, cy: number, vx: number) => {
    const ice = d.ice;
    if (!ice || !ice.icicles.length) return;
    const r = ice.cv.getBoundingClientRect();
    if (cx < r.left - 6 || cx > r.right + 6 || cy < r.top - 6 || cy > r.bottom + 6) return;
    const k = d.w / r.width, lx = (cx - r.left) * k;
    ice.icicles = ice.icicles.filter((c) => {
      if (Math.abs(c.x - lx) > 9 * k || c.len < 1.5) return true;
      shard(r.left + c.x / k, r.top + (ice.base - ice.under[Math.round(c.x)]) / k, c.len, c.w, vx);
      return false;
    });
    ice.dirty = true;
  };

  const drawDust = (d: Dust) => {
    d.dirty = false;
    const { g, w, h, depth, cap, edge, rough, top } = d, u = 1 / d.k;   // u: one screen px, in its px
    g.setTransform(d.scale, 0, 0, d.scale, 0, 0);
    g.clearRect(0, 0, w, h);
    // Its top smoothed over a few screen px, so the outline is a soft drift
    // rather than every grain (which read as crunchy).
    const n = Math.max(1, Math.round(4 / d.k)), sm = new Float32Array(w), sum = new Float64Array(w + 1);
    const bunch = d.spill * d.max * 0.7;   // (tilting: ?tilt=1)
    for (let x = 0; x < w; x++) sum[x + 1] = sum[x] + Math.min(depth[x], cap[x] + bunch);
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, x - n), b = Math.min(w, x + n + 1);
      sm[x] = Math.min(cap[x] + bunch, (sum[b] - sum[a]) / (b - a));
    }
    // One soft shape, lit from above: bright on top, shading to a cool tone
    // where it sits on the cover, casting a faint blurred shadow (no outline).
    const lift = (x: number) => (sm[x] + (rough[x] - 0.5) * Math.min(0.5, sm[x] * 0.12)) * u;
    const path = new Path2D();
    let on = false, x0 = 0;
    const close = (x1: number) => { for (let x = x1; x >= x0; x--) path.lineTo(x + 0.5, top + edge[x]); path.closePath(); on = false; };
    for (let x = 0; x < w; x++) {
      if (sm[x] < 0.15) { if (on) close(x - 1); continue; }
      const y = top + edge[x] - lift(x);
      if (!on) { path.moveTo(x + 0.5, top + edge[x]); x0 = x; on = true; }
      path.lineTo(x + 0.5, y);
    }
    if (on) close(w - 1);
    const hi = top - d.max * u, lo = top + Math.max(2, d.max * 0.15) * u;
    const fill = g.createLinearGradient(0, hi, 0, lo);
    fill.addColorStop(0, col.snow); fill.addColorStop(0.45, col.snow); fill.addColorStop(1, col.grain);
    g.save();
    g.shadowColor = col.shadow; g.shadowBlur = 3 * d.k * d.scale; g.shadowOffsetY = 0.8 * d.k * d.scale;
    g.fillStyle = fill; g.fill(path);
    g.restore();
    // Fine grain: a few faint flecks in it, fixed per column.
    g.fillStyle = col.grain;
    for (let x = 2; x < w - 2; x += Math.max(1, Math.round(3 / d.k))) {
      const s = sm[x];
      if (s < 2) continue;
      const r = rough[(x * 7) % w], f = (r * 9.7) % 1;
      if (f > 0.55) continue;
      g.globalAlpha = 0.18 + f * 0.25;
      g.fillRect(x, top + edge[x] - (s * (0.15 + r * 0.7)) * u, 0.8 * u, 0.8 * u);
    }
    g.globalAlpha = 1;
  };
  const addDust = (host: HTMLElement | null, shape: HTMLElement | null, onCard = false) => {
    if (!host || !shape || !shape.offsetWidth) return;
    const cv = document.createElement('canvas');
    cv.className = 'snow-dust'; cv.setAttribute('aria-hidden', 'true');
    if (onCard) shape.after(cv); else host.appendChild(cv);   // on a card: over the cover, under its title
    const d: Dust = { host, shape, onCard, cv, g: cv.getContext('2d')!, w: 0, h: 0, scale: 1, k: 1, top: 0, clip: '', edge: new Float32Array(0), room: new Float32Array(0), depth: new Float32Array(0), rough: new Float32Array(0), cap: new Float32Array(0), seen: false, dirty: true, ice: null, max: onCard ? DEPTH : DEPTH * 0.4, spill: 0, phase: [0, 0, 0].map(() => Math.random() * 6.3) };
    dusts.push(d);
    sizeDust(d);
  };
  let cards = [...document.querySelectorAll<HTMLElement>('.stage .card')];
  // Phones: the snow is the top of the page, so only the first row of covers.
  if (phone) { const t0 = Math.min(...cards.map((c) => c.offsetTop)); cards = cards.filter((c) => c.offsetTop < t0 + 40); }
  const watch = new IntersectionObserver((es) => { for (const e of es) { const d = dusts.find((q) => q.host === e.target); if (d) d.seen = e.isIntersecting; } });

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
        if (d.depth[x] >= d.cap[x]) continue;
        added = true;
        const add = d.max / 6 * (0.5 + Math.random());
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
    brushGround(cx, cy, speed, vx);
    for (const d of dusts) {
      if (!d.seen || !d.w) continue;
      snap(d, cx, cy, vx);
      const r = d.cv.getBoundingClientRect();
      if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom + 12) continue;
      const k = d.w / r.width, lx = (cx - r.left) * k;
      const x0 = Math.round(lx), reach = Math.round((phone ? 14 : 16) * k);
      if (x0 < 0 || x0 >= d.w || cy - r.top < PAD - 6) continue;
      let got = 0;
      const frac = Math.min(0.95, 0.25 + speed / 1500);
      for (let x = Math.max(0, x0 - reach); x < Math.min(d.w, x0 + reach); x++) {
        const fall = 1 - Math.abs(x - x0) / reach, dh = d.depth[x] * frac * fall;
        d.depth[x] -= dh; got += dh;
      }
      // A little pushed ahead; the rest puffs off as dust.
      const ahead = x0 + Math.sign(vx) * (reach + Math.round(4 * k));
      if (Math.abs(vx) > 200 && ahead > 2 && ahead < d.w - 3) for (let j = -3; j <= 3; j++) d.depth[ahead + j] += got * 0.3 / 7;
      settle(d, x0 - reach - 8, x0 + reach + 8 * Math.ceil(k));
      d.dirty = true;
      got /= k;   // columns are its px; the snow counted in screen px
      if (got > 0.5) puff(cx, r.top + (d.top + d.edge[Math.min(d.w - 1, x0)]) / k, Math.min(18, Math.ceil(got / 1.5)), vx * 0.25);
    }
  };
  // The avatar flipping over knocks all its snow off, the same puff as wiping it.
  const shake = (d: Dust) => {
    const r = d.cv.getBoundingClientRect(), k = r.width / d.w;
    if (!r.width || !d.depth.some((v) => v > 0.4)) return;
    // The pile itself slides off in a few chunks that tip over and drop,
    // shedding powder as they go (copies of its canvas, so nothing redraws).
    const parts = 3, cw = d.w / parts;
    for (let i = 0; i < parts; i++) {
      const c = document.createElement('canvas');
      const sx = Math.round(i * cw * d.scale), sw = Math.round(cw * d.scale);
      c.width = sw; c.height = d.cv.height;
      c.getContext('2d')!.drawImage(d.cv, sx, 0, sw, d.cv.height, 0, 0, sw, d.cv.height);
      c.className = 'snow-chunk'; c.setAttribute('aria-hidden', 'true');
      Object.assign(c.style, { left: `${r.left + i * cw * k}px`, top: `${r.top}px`, width: `${cw * k}px`, height: `${r.height}px` });
      document.body.appendChild(c);
      const side = i - (parts - 1) / 2, dir = side || (Math.random() - 0.5);
      const fall = 70 + Math.random() * 40, drift = dir * (14 + Math.random() * 10), spin = dir * (25 + Math.random() * 30);
      const delay = Math.abs(side) * 40 + Math.random() * 60;
      c.animate([
        { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${drift * 0.3}px, -3px) rotate(${spin * 0.2}deg)`, opacity: 1, offset: 0.18 },
        { transform: `translate(${drift}px, ${fall}px) rotate(${spin}deg)`, opacity: 0 },
      ], { duration: 650 + Math.random() * 150, delay, easing: 'cubic-bezier(0.45, 0, 0.85, 0.5)', fill: 'both' }).finished.then(() => c.remove(), () => c.remove());
    }
    for (let x = 0; x < d.w; x += Math.max(1, Math.round(3 / k))) {
      const s = Math.min(d.depth[x], d.cap[x]);
      if (s > 0.4) puff(r.left + x * k, r.top + (d.top + d.edge[x] - s / d.k) * k, Math.min(6, Math.ceil(s * 1.5)), (x / d.w - 0.5) * 160);
    }
    d.depth.fill(0); d.dirty = true; drawDust(d);
  };
  const knockOff = (host: Element | null) => {
    const d = dusts.find((q) => q.host === host);
    if (!d) return;
    host!.addEventListener('pointerenter', () => shake(d));
    new MutationObserver(() => { if (host!.classList.contains('peek')) shake(d); }).observe(host!, { attributes: true, attributeFilter: ['class'] });
  };
  // ---- Tilting the phone -----------------------------------------------
  // Tip the phone and the snow slides toward the low side, bunches against
  // the edge and drops off it in clumps. Trying it out: ?tilt=1.
  const tiltOn = phone && new URLSearchParams(location.search).get('tilt') === '1';
  const GRIP = 0.12;          // sin of the angle it starts to slide at (about 7°)
  const SLIDE = 520;          // how fast it slides, screen px/s at full tilt
  let tiltRaw = 0, tiltNow = 0, tiltRaf = 0, tiltT = 0;
  // A slice of the pile at its low end, tipped off the edge as one clump.
  const dropClump = (d: Dust, right: boolean, amount: number) => {
    const r = d.cv.getBoundingClientRect(), k = r.width / d.w;
    if (!r.width) return;
    const cols = Math.max(4, Math.min(d.w * 0.25, Math.round(amount * 1.4 / k)));
    const c = document.createElement('canvas');
    const sw = Math.round(cols * d.scale), sx = right ? d.cv.width - sw : 0;
    c.width = sw; c.height = d.cv.height;
    c.getContext('2d')!.drawImage(d.cv, sx, 0, sw, d.cv.height, 0, 0, sw, d.cv.height);
    c.className = 'snow-chunk'; c.setAttribute('aria-hidden', 'true');
    Object.assign(c.style, { left: `${right ? r.right - cols * k : r.left}px`, top: `${r.top}px`, width: `${cols * k}px`, height: `${r.height}px` });
    document.body.appendChild(c);
    const dir = right ? 1 : -1, drift = dir * (18 + Math.random() * 14), spin = dir * (40 + Math.random() * 50), fall = 80 + Math.random() * 50;
    c.animate([
      { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${drift * 0.4}px, 2px) rotate(${spin * 0.25}deg)`, opacity: 1, offset: 0.2 },
      { transform: `translate(${drift}px, ${fall}px) rotate(${spin}deg)`, opacity: 0 },
    ], { duration: 600 + Math.random() * 150, easing: 'cubic-bezier(0.45, 0, 0.85, 0.5)', fill: 'both' }).finished.then(() => c.remove(), () => c.remove());
    const x = right ? d.w - 1 : 0;
    puff(right ? r.right : r.left, r.top + (d.top + d.edge[x]) * k, Math.min(10, Math.ceil(amount)), dir * 60);
    // The slice it took goes with it.
    for (let i = 0; i < cols; i++) d.depth[right ? d.w - 1 - i : i] *= 0.15;
  };
  const off = new Map<Dust, number>();   // snow gone over the edge, screen px of pile, not yet dropped
  const slide = (now: number) => {
    tiltRaf = 0;
    const dt = tiltT ? Math.min(0.05, (now - tiltT) / 1000) : 0; tiltT = now;
    tiltNow += (tiltRaw - tiltNow) * Math.min(1, dt * 10);
    const g = Math.sin(tiltNow * Math.PI / 180), push = Math.abs(g) - GRIP;
    // Held level again, the bunched-up snow slumps back along the top.
    let slumping = false;
    if (push <= 0) for (const d of dusts) if (d.spill > 0) {
      d.spill = Math.max(0, d.spill - dt * 1.5); slumping = true;
      settle(d, 0, d.w); d.dirty = true; if (d.seen) drawDust(d);
    }
    if (push > 0 && !document.hidden) {
      const right = g > 0;
      for (const d of dusts) {
        if (!d.seen || !d.w) continue;
        const r = d.cv.getBoundingClientRect(); if (!r.width) continue;
        const { depth, w } = d;
        // Fraction of each column carried to the next one down, this frame.
        const c = Math.min(0.5, push * SLIDE * dt * (w / r.width));
        let moved = 0, lost = 0;
        if (right) {
          lost = depth[w - 1] * c * 0.7;   // the edge holds some back: it bunches up there
          depth[w - 1] -= lost;
          for (let x = w - 2; x >= 0; x--) { const m = depth[x] * c; depth[x] -= m; depth[x + 1] += m; moved += m; }
        } else {
          lost = depth[0] * c * 0.7;
          depth[0] -= lost;
          for (let x = 1; x < w; x++) { const m = depth[x] * c; depth[x] -= m; depth[x - 1] += m; moved += m; }
        }
        d.spill = Math.min(1, d.spill + dt * 3);
        if (moved < 0.01 && lost < 0.01) continue;
        d.dirty = true;
        const k = w / r.width, o = (off.get(d) || 0) + lost / k;
        // Enough has gone over to make a clump: it falls.
        if (o > 6) { dropClump(d, right, o); off.set(d, 0); } else off.set(d, o);
      }
      for (const d of dusts) if (d.dirty && d.seen) drawDust(d);
    }
    // Keeps going while tipped (or still easing back level).
    if (push > 0 || slumping || Math.abs(tiltRaw - tiltNow) > 0.5) tiltRaf = requestAnimationFrame(slide); else tiltT = 0;
  };
  // Which way gravity pulls across the screen, from the accelerometer: it
  // works however the phone is held (the orientation angles lose the
  // side-to-side turn of a phone held upright, the way it's usually held).
  // iOS reports gravity itself; other phones report the opposite.
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const onTilt = (e: DeviceMotionEvent) => {
    const q = e.accelerationIncludingGravity;
    if (!q || q.x == null || q.y == null) return;
    const a = (screen.orientation?.angle ?? 0) % 360;
    const across = a === 90 ? -q.y : a === 270 ? q.y : a === 180 ? -q.x : q.x;   // along the screen's width, as it's held
    const s = Math.max(-1, Math.min(1, (ios ? across : -across) / 9.81));
    tiltRaw = Math.asin(s) * 180 / Math.PI;   // + : the right side low
    if (!tiltRaf) tiltRaf = requestAnimationFrame(slide);
  };
  if (tiltOn) {
    const DME = window.DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
    if (DME?.requestPermission) {
      // iOS asks first, and only from a tap; until it's allowed, every tap asks.
      const ask = () => {
        DME.requestPermission!().then((s) => {
          if (s !== 'granted') return;
          removeEventListener('touchend', ask);
          addEventListener('devicemotion', onTilt);
        }).catch(() => {});
      };
      addEventListener('touchend', ask);
    } else addEventListener('devicemotion', onTilt);
  }

  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') brush(e.clientX, e.clientY, e.timeStamp); }, { passive: true });
  addEventListener('touchstart', () => { last = null; }, { passive: true });
  addEventListener('touchmove', (e) => { const q = e.touches[0]; if (q) brush(q.clientX, q.clientY, e.timeStamp); }, { passive: true });

  // ---- The falling snow -----------------------------------------------------
  // Each flake on its own path, the way snow falls: drifting down at a pace
  // set by how near it is, fluttering side to side on its own rhythm, turning
  // slowly, all leaning with a gentle, shifting breeze. One canvas just across
  // the top strip, drawing a few pre-made flake shapes; nothing else per frame.
  const fallCv = document.createElement('canvas');
  fallCv.className = 'snow-flakes'; fall.appendChild(fallCv);
  const fallCtx = fallCv.getContext('2d')!;
  const fk = () => Math.min(devicePixelRatio || 1, 1.5);
  let sprites: HTMLCanvasElement[] = [];
  let fallFade = 1;   // how strong the flakes are (lighter on the light page, tokens.css)
  const SIZES = 12;   // sprite i is about 0.6 + i * 0.25 px across its radius
  // Trying out: ?flakes=dots, fine round specks, many more of them.
  const dots = new URLSearchParams(location.search).get('flakes') === 'dots';
  const paintSheets = () => {   // the flake shapes, in the theme's colour
    const big = parseFloat(getComputedStyle(root).getPropertyValue('--snow-speck-scale')) || 1, k = fk() * 2;
    fallFade = parseFloat(getComputedStyle(root).getPropertyValue('--snow-fall-opacity')) || 1;
    sprites = [];
    for (let i = 0; i < SIZES * 3; i++) {
      const r = (dots ? 0.45 + (i % SIZES) * 0.13 : 0.6 + (i % SIZES) * 0.25) * big, n = Math.ceil(r * 2.6 + 2);
      const c = document.createElement('canvas'); c.width = c.height = Math.ceil(n * k);
      const g = c.getContext('2d')!; g.scale(k, k); g.translate(n / 2, n / 2);
      if (dots) {
        // A round speck, crisp with a slightly soft rim.
        g.fillStyle = col.fall;
        g.globalAlpha = 0.4; g.beginPath(); g.arc(0, 0, r * 1.3, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
        sprites.push(c); continue;
      }
      g.fillStyle = col.fall; g.strokeStyle = col.fall; g.lineCap = 'round';
      // A loose clump: a few small lumps stuck together, never quite round.
      const lumps = 3 + Math.floor(Math.random() * 4);
      for (let m = 0; m < lumps; m++) {
        const a = Math.random() * Math.PI * 2, d = m ? r * (0.25 + Math.random() * 0.4) : 0;
        g.globalAlpha = m ? 0.75 + Math.random() * 0.25 : 1;
        g.beginPath(); g.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * (0.35 + Math.random() * 0.3), r * (0.28 + Math.random() * 0.25), Math.random() * 3, 0, Math.PI * 2); g.fill();
      }
      sprites.push(c);
    }
  };
  interface Flake { x: number; y: number; z: number; s: number; ph: number; amp: number; w: number; rot: number; spin: number }
  let flakes: Flake[] = [], fw = 0, fh = 0;
  const newFlake = (y?: number): Flake => {
    const z = Math.random() ** 1.6;   // most far off (small, slow, faint), a few near
    return {
      x: Math.random() * fw, y: y ?? -6, z,
      s: Math.min(SIZES - 1, Math.round(z * (SIZES - 1) * (0.7 + Math.random() * 0.3))) + SIZES * Math.floor(Math.random() * 3),
      ph: Math.random() * 6.3, amp: 3 + Math.random() * 9 * (0.4 + z), w: 0.5 + Math.random() * 1.1,
      rot: Math.random() * 6.3, spin: (Math.random() - 0.5) * 1.4,
    };
  };
  let flakeRaf = 0, flakeT = 0, clock = 0;
  const drawFlakes = (t: number) => {
    const dt = Math.min(0.05, flakeT ? (t - flakeT) / 1000 : 0); flakeT = t; clock += dt;
    const g = fallCtx, k = fk();
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, fallCv.width, fallCv.height);
    const fade = fallFade;
    const breeze = 5 * Math.sin(clock * 0.09) + 3 * Math.sin(clock * 0.23 + 1);
    for (const f of flakes) {
      // (dots: falling steadily, as snow does seen from a little way off,
      // the near ones faster: parallax; only a slight sway)
      f.y += (dots ? 40 + 120 * f.z : 7 + 30 * f.z) * dt;
      f.x += (breeze * (0.4 + f.z) + Math.cos(clock * f.w + f.ph) * f.amp * f.w * (dots ? 0.35 : 1)) * dt;
      f.rot += f.spin * dt;
      if (f.y > fh + 6) Object.assign(f, newFlake());
      if (f.x < -8) f.x += fw + 16; else if (f.x > fw + 8) f.x -= fw + 16;
      const sp = sprites[f.s];
      const c = Math.cos(f.rot) / 2, si = Math.sin(f.rot) / 2;   // sprites are drawn at twice the canvas's density
      g.globalAlpha = (dots ? 0.45 + 0.5 * f.z : 0.3 + 0.55 * f.z) * fade;
      g.setTransform(c, si, -si, c, f.x * k, f.y * k);
      g.drawImage(sp, -sp.width / 2, -sp.height / 2);
    }
    flakeRaf = requestAnimationFrame(drawFlakes);
  };
  let fallSeen = true;
  const flakesOn = () => { if (!flakeRaf && !document.hidden && fallSeen && sprites.length) { flakeT = 0; flakeRaf = requestAnimationFrame(drawFlakes); } };
  const flakesOff = () => { cancelAnimationFrame(flakeRaf); flakeRaf = 0; };
  // Not drawn once it's scrolled out of view (phones, where it scrolls with the page).
  new IntersectionObserver(([e]) => { if (dots && phone) return;   // (faded by scroll instead, below)
    fallSeen = e.isIntersecting; if (fallSeen) { if (timer) flakesOn(); } else flakesOff(); }).observe(fall);
  // Phones, over the whole screen (dots): it fades out as the page scrolls
  // down past the first covers, and stops once gone; back up, it returns.
  const FADE_FROM = 120, FADE_TO = 420;   // scrolled, CSS px
  if (dots && phone) {
    let q = 0;
    const fadeFall = () => {
      q = 0;
      const o = Math.max(0, Math.min(1, 1 - (scrollY - FADE_FROM) / (FADE_TO - FADE_FROM)));
      fallCv.style.opacity = o < 1 ? o.toFixed(3) : '';
      const seen = o > 0;
      if (seen !== fallSeen) { fallSeen = seen; if (seen) { if (timer) flakesOn(); } else flakesOff(); }
    };
    addEventListener('scroll', () => { if (!q) q = requestAnimationFrame(fadeFall); }, { passive: true });
    fadeFall();
  }
  const sizeFlakes = (h: number) => {
    fw = fall.clientWidth || innerWidth; fh = h;
    fallCv.width = Math.round(fw * fk()); fallCv.height = Math.round(fh * fk());
    fallCv.style.width = `${fw}px`; fallCv.style.height = `${fh}px`;
    const want = Math.round(fw * fh / (dots ? 1500 : 2400));
    while (flakes.length < want) flakes.push(newFlake(Math.random() * fh));
    flakes.length = want;
    for (const f of flakes) { if (f.x > fw) f.x = Math.random() * fw; if (f.y > fh) f.y = Math.random() * fh; }
  };
  const sizeFall = () => {   // down to just past the first covers' tops
    if (dots) { sizeFlakes(innerHeight); puffSize(); return; }   // (dots: the whole screen, over everything)
    const tops = dusts.filter((d) => d.onCard).map((d) => d.host.getBoundingClientRect().top + (phone ? scrollY : 0)).filter((t) => t > 0);
    const h = Math.round((tops.length ? Math.min(...tops) : 240) + 24);
    fall.style.height = `${h}px`;
    sizeFlakes(h);
    puffSize(h);
  };
  // Tall enough for a snapped icicle to fall from under the covers.
  const puffSize = (h = 0) => {
    const lows = dusts.filter((d) => d.ice).map((d) => d.host.getBoundingClientRect().bottom + (phone ? scrollY : 0));
    const ph = Math.round(Math.max(h + 40, lows.length ? Math.max(...lows) + 160 : 0));
    puffCv.style.height = `${ph}px`;
    puffH = ph;
    if (puffCv.width) { puffCv.width = 0; ensurePuffs(); }
  };

  // ---- Brushed-off dust: drawn only while there is some ---------------------
  const puffs: Puff[] = [];
  // Its canvas only has pixels while something is falling on it (it's most
  // of the screen on desktop; ~20MB held for nothing otherwise).
  let puffH = 0;
  const ensurePuffs = () => { if (!puffCv.width) { puffCv.width = Math.round(puffCv.clientWidth * dpr()); puffCv.height = Math.round(puffH * dpr()); } };
  let puffRaf = 0, puffT = 0;
  const puff = (cx: number, cy: number, n: number, vx: number) => {
    ensurePuffs();
    const o = puffCv.getBoundingClientRect();
    for (let k = 0; k < n && puffs.length < 300; k++) {
      const max = 0.6 + Math.random() * 0.7;
      puffs.push({ x: cx - o.left + (Math.random() - 0.5) * 8, y: cy - o.top - Math.random() * 3, vx: vx + (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 70, life: max, max, r: 0.6 + Math.random() * 0.9 });
    }
    if (!puffRaf) { puffT = 0; puffRaf = requestAnimationFrame(drawPuffs); }
  };
  const shard = (x: number, y: number, len: number, w: number, vx: number) => {
    ensurePuffs();
    const o = puffCv.getBoundingClientRect();
    puffs.push({ x: x - o.left, y: y - o.top, vx: vx * 0.15 + (Math.random() - 0.5) * 30, vy: 10, life: 1.4, max: 1.4, r: w / 2, len, spin: (Math.random() - 0.5) * 3 + vx * 0.004, a: 0 });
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
      if (p.len) {   // a snapped icicle: falls, turning, and fades
        p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a! += p.spin! * dt; p.life -= dt;
        if (p.life <= 0 || p.y > puffCv.clientHeight) { puffs.splice(i, 1); continue; }
        g.globalAlpha = Math.min(1, 2 * p.life / p.max);
        g.save(); g.translate(p.x, p.y); g.rotate(p.a!);
        g.fillStyle = col.ice; g.beginPath(); g.moveTo(-p.r, 0); g.lineTo(0, p.len); g.lineTo(p.r, 0); g.closePath(); g.fill();
        g.strokeStyle = col.iceEdge; g.lineWidth = 0.5; g.stroke();
        g.restore(); g.fillStyle = col.snow;
        continue;
      }
      p.vx *= 1 - 3 * dt; p.vy = p.vy * (1 - 2 * dt) + 160 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.life <= 0) { puffs.splice(i, 1); continue; }
      g.globalAlpha = 0.8 * p.life / p.max;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    puffRaf = puffs.length ? requestAnimationFrame(drawPuffs) : 0;
    if (!puffRaf) { puffCv.width = 0; puffCv.height = 0; }
  };

  // ---- The drift along the bottom ---------------------------------------------
  // Snow banked up along the foot of the screen: low in the middle and rising
  // toward both sides, a valley that frames the covers. It builds up slowly
  // (redrawn on the slow timer only while it grows), then just sits there.
  const ground = document.createElement('canvas');
  ground.className = 'snow-ground'; ground.setAttribute('aria-hidden', 'true');
  const groundCtx = ground.getContext('2d')!;
  const GROUND_SECONDS = 45;
  // The drift along the bottom of the page; ?ground=0 leaves it out.
  const groundOn = new URLSearchParams(location.search).get('ground') !== '0';
  let groundDirty = true, gw = 0, gh = 0;
  let gDepth = new Float32Array(0), gCap = new Float32Array(0);   // its height and its full height, per px column (CSS px)
  const gPhase = [0, 0].map(() => Math.random() * 6.3);
  // Its full height at x: the valley, plus long drifts.
  const bank = (x: number) => {
    const u = Math.abs(2 * x / gw - 1);
    const drifts = 0.05 * Math.sin(x / 90 + gPhase[0]) + 0.035 * Math.sin(x / 37 + gPhase[1]);
    return Math.max(0, 0.1 + 0.9 * u ** 2.4 + drifts * (0.4 + u)) * gh;
  };
  // The same powder as on the covers: a fine unevenness along its top, fixed.
  let gRough = new Float32Array(0);
  const sizeGround = () => {
    const old = gDepth, ow = gw;
    gw = Math.round(innerWidth);
    gh = Math.round(phone ? Math.min(70, innerHeight * 0.09) : Math.min(120, innerHeight * 0.14));   // its highest, at the sides
    const k = dpr();
    ground.width = Math.round(gw * k); ground.height = Math.round((gh + 12) * k);
    ground.style.height = `${gh + 12}px`;
    // Phones: at the very end of the page (the page scrolls; pinned to the
    // screen it would sit over the titles going past).
    if (phone) ground.style.top = `${document.documentElement.scrollHeight - gh - 12}px`;
    gCap = new Float32Array(gw + 1); gDepth = new Float32Array(gw + 1); gRough = new Float32Array(gw + 1);
    for (let x = 0; x <= gw; x++) {
      gCap[x] = bank(x); gRough[x] = Math.random();
      if (old.length) gDepth[x] = Math.min(gCap[x], old[Math.min(old.length - 1, Math.round(x * ow / gw))]);
    }
    for (let k2 = 0; k2 < 3; k2++) for (let x = 1; x < gw; x++) gRough[x] = (gRough[x - 1] + gRough[x] + gRough[x + 1]) / 3;
    groundDirty = true;
  };
  const TOP = 12;   // room above its highest point on the canvas
  const gSurface = (x: number) => gh + TOP - gDepth[x] - (gRough[x] - 0.5) * Math.min(1.2, gDepth[x] * 0.3);
  const drawGround = () => {
    groundDirty = false;
    const g = groundCtx, k = dpr();
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, gw, gh + TOP);
    // Its top smoothed a little (as on the covers), so a wipe leaves a soft dent.
    const path = new Path2D(); path.moveTo(0, gh + TOP);
    for (let x = 0; x <= gw; x++) {
      const a = Math.max(0, x - 2), b = Math.min(gw, x + 2);
      let sum = 0; for (let q = a; q <= b; q++) sum += gSurface(q);
      path.lineTo(x, sum / (b - a + 1));
    }
    path.lineTo(gw, gh + TOP); path.closePath();
    // One bank, lit from above like the covers' snow, with the same shadow
    // they cast: tight, soft, falling a touch below (no outline, no second ridge).
    g.save(); g.shadowColor = col.shadow; g.shadowBlur = 3 * k; g.shadowOffsetY = 0.8 * k;
    g.fillStyle = col.snow; g.fill(path); g.restore();
    // Shading to a cool tone in its lower part, following its surface (as the
    // covers' snow does), so it reads as a bank, not a flat cut-out.
    const shadeA = parseFloat(getComputedStyle(root).getPropertyValue('--snow-ground-shade')) || 0.4;
    g.fillStyle = col.grain;
    for (let step = 0; step < 12; step++) {   // fine steps, so it blends with no visible bands
      const f = 0.35 + step * 0.05;
      g.globalAlpha = shadeA / 12;
      for (let x = 0; x <= gw; x++) {
        const d = gDepth[x];
        if (d < 4) continue;
        const y = gh + TOP - d * (1 - f);
        g.fillRect(x, y, 1, gh + TOP - y);
      }
    }
    g.globalAlpha = 1;
    // Faint grain through it, as on the covers.
    g.fillStyle = col.grain;
    for (let x = 2; x < gw - 2; x += 3) {
      const r = gRough[(x * 7) % gRough.length], f = (r * 9.7) % 1, d = gDepth[x];
      if (f > 0.55 || d < 3) continue;
      g.globalAlpha = 0.18 + f * 0.25;
      g.fillRect(x, gSurface(x) + d * (0.1 + ((r * 31.3) % 1) * 0.8), 0.8, 0.8);
    }
    g.globalAlpha = 1;
  };
  // Builds up (and fills back in where it was wiped) at the same slow pace.
  const growGround = (dt: number) => {
    let grew = false;
    for (let x = 0; x <= gw; x++) if (gDepth[x] < gCap[x]) { gDepth[x] = Math.min(gCap[x], gDepth[x] + gCap[x] * dt / GROUND_SECONDS + dt * 0.4); grew = true; }
    if (grew) groundDirty = true;
    if (groundDirty) drawGround();
  };
  // Wiping it: the snow above the pointer is pushed off around it, with the
  // same puff as on the covers.
  const brushGround = (cx: number, cy: number, speed: number, vx: number) => {
    if (!groundOn || !gw) return;
    const r = ground.getBoundingClientRect();
    if (cy < r.top || cy > r.bottom || cx < r.left || cx > r.right) return;
    const x0 = Math.round(cx - r.left), level = r.bottom - cy;   // the pointer's height above its foot
    if (x0 < 0 || x0 > gw || gDepth[x0] < level - 4) return;      // above the snow
    const reach = phone ? 18 : 22, frac = Math.min(0.9, 0.3 + speed / 1500);
    let got = 0;
    for (let x = Math.max(0, x0 - reach); x <= Math.min(gw, x0 + reach); x++) {
      const t = 1 - Math.abs(x - x0) / reach, fall = t * t * (3 - 2 * t);
      const above = Math.max(0, gDepth[x] - Math.max(0, level - 6));
      const dh = above * frac * fall; gDepth[x] -= dh; got += dh;
    }
    // The edges of the dent slump to a slope, as snow does (no sheer walls).
    const a = Math.max(0, x0 - reach - 60), b = Math.min(gw - 1, x0 + reach + 60);
    for (let pass = 0; pass < 12; pass++) for (let x = a; x < b; x++) {
      const diff = gDepth[x] - gDepth[x + 1];
      if (Math.abs(diff) > 0.8) { const m = (Math.abs(diff) - 0.8) / 2 * Math.sign(diff); gDepth[x] -= m; gDepth[x + 1] += m; }
    }
    groundDirty = true;
    if (got > 2 && !phone) puff(cx, cy - 4, Math.min(22, Math.ceil(got / 12)), vx * 0.25);   // (on phones the dust layer is up at the top of the page)
  };
  // ---- Running it -----------------------------------------------------------
  // The dusting builds on a slow timer (not every frame), only while the tab
  // is in front, and redraws only the covers whose snow changed.
  let timer = 0, lastTick = 0;
  const tick = () => {
    const now = performance.now(), dt = Math.min(0.5, (now - lastTick) / 1000); lastTick = now;
    for (const d of dusts) {
      if (!d.seen) continue;
      // The covers change shape and size between the row and the grid: refit.
      const k = shownScale(d);
      if (d.shape.style.clipPath !== d.clip || Math.abs(k - d.k) / d.k > 0.12) sizeDust(d);
    }
    grow(dt);
    if (groundOn) growGround(dt);
    for (const d of dusts) if (d.seen) growIce(d, dt);
    for (const d of dusts) { if (d.dirty && d.seen) drawDust(d); if (d.ice?.dirty && d.seen) drawIce(d); }
  };
  const run = () => { if (!timer && !document.hidden) { lastTick = performance.now(); timer = window.setInterval(tick, 150); } flakesOn(); };
  const stop = () => { clearInterval(timer); timer = 0; flakesOff(); };
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : run()));
  // Brushing redraws straight away (between ticks).
  const redraw = () => { if (groundDirty && groundOn) drawGround(); for (const d of dusts) { if (d.dirty && d.seen) drawDust(d); if (d.ice?.dirty && d.seen) drawIce(d); } };
  addEventListener('pointermove', redraw, { passive: true });
  addEventListener('touchmove', redraw, { passive: true });
  let resizeT = 0;
  addEventListener('resize', () => { clearTimeout(resizeT); resizeT = window.setTimeout(() => { for (const d of dusts) sizeDust(d); sizeFall(); sizeGround(); }, 150); });
  const retheme = () => { recolor(); paintSheets(); groundDirty = true; };
  new MutationObserver(retheme).observe(root, { attributes: true, attributeFilter: ['data-scheme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', retheme);

  // In after the covers have slid in, so it never competes with the entrance.
  let started = false;
  const start = () => {
    if (started) return; started = true;
    recolor();
    for (const c of cards) addDust(c, c.querySelector<HTMLElement>('.cover'), true);
    // The other solid surfaces up top: the avatar and the view buttons.
    addDust(document.querySelector<HTMLElement>('.site-header .photo'), document.querySelector<HTMLElement>('.site-header .face.front .surface'));
    addDust(document.getElementById('view-tools'), document.querySelector<HTMLElement>('#view-tools > .smooth-layer'));
    for (const d of dusts) watch.observe(d.host);
    knockOff(document.querySelector('.site-header .photo'));
    // The falling snow goes behind the covers: into the row's stage, under its cards.
    const stage = document.querySelector('.stage');
    if (dots) fall.classList.add('all'); else if (stage) stage.prepend(fall);
    fall.hidden = false; puffCv.hidden = false;
    if (groundOn) { document.body.appendChild(ground); sizeGround(); }
    paintSheets(); sizeFall();
    run();
    requestAnimationFrame(() => root.classList.add('snow-on'));
  };
  addEventListener('work:entered', start, { once: true });
  setTimeout(start, 4000);
}
