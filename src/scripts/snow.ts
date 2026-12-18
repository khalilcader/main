// The holiday snowfall (Snow.astro). Flakes drift down the top of the page and
// settle on the covers' top edges, building into little caps; sweep the cursor
// (a finger on phones) through a cap to wipe it off. The snow feels the row
// move: dragging or flicking it blows the falling flakes along, and a sharp
// start or stop slides the settled snow across the cover and spills it off
// the end. Over time icicles grow under the covers; sweep through them (or
// flick the row hard) and they snap off, fall and shatter, then slowly regrow.
//
// One canvas over the covers (under the header), pointer-events none; all
// input is read on window. Nothing at all for reduced motion; paused in a
// background tab. Dec 12 to Jan 2 by the visitor's date; ?snow=1 / ?snow=0.

const inSeason = (d: Date) => (d.getMonth() === 11 && d.getDate() >= 12) || (d.getMonth() === 0 && d.getDate() <= 2);

const N = 160;            // cap columns per cover
const G = 1500;           // gravity for falling snow and ice, px/s²
const GRIP = 900;         // px/s²: the most friction can speed up or slow down the settled snow
const ICE_DELAY = 8;      // s after the snow starts before icicles begin to form

interface Flake { x: number; y: number; r: number; v: number; a: number; sway: number; phase: number }
interface Bit { x: number; y: number; vx: number; vy: number; r: number; life: number; max: number; ice?: boolean }
interface Rect { left: number; top: number; width: number; height: number; rad: number }
interface Icicle { u: number; len: number; max: number; rate: number; w: number; bend: number; drip: number }
interface Cap {
  el: HTMLElement; h: Float32Array; lump: Float32Array; rect: Rect | null; prevLeft: number | null;
  vx: number; pvx: number; sv: number; ice: Icicle[] | null;   // sv: the settled snow's own velocity
}
interface Shard { x: number; y: number; vx: number; vy: number; len: number; w: number; bend: number; rot: number; vr: number; floor: number }

export function mountSnow(canvas: HTMLCanvasElement | null) {
  if (!canvas) return;
  const force = new URLSearchParams(location.search).get('snow');
  if (force === '0' || (force !== '1' && !inSeason(new Date()))) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.hidden = false;

  const root = document.documentElement;
  const phone = root.classList.contains('mobile');
  const HMAX = phone ? 9 : 14;        // tallest a cap gets, px
  const ICE_MAX = phone ? 14 : 26;    // longest an icicle gets, px

  // Colours (tokens.css), refreshed with the theme.
  let col = { flake: '#fff', cap: '#fff', shade: '#e3eaf4', edge: 'rgba(0,0,0,0.2)', shadow: 'rgba(0,0,0,0.15)', ice: 'rgba(200,220,240,0.8)', glint: 'rgba(255,255,255,0.8)' };
  const recolor = () => {
    const s = getComputedStyle(root), v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
    col = {
      flake: v('--color-snow', '#fff'), cap: v('--color-snow-cap', '#fff'), shade: v('--color-snow-shade', '#e3eaf4'), edge: v('--color-snow-edge', 'rgba(0,0,0,0.2)'),
      shadow: v('--color-snow-shadow', 'rgba(0,0,0,0.15)'), ice: v('--color-ice', 'rgba(200,220,240,0.8)'), glint: v('--color-ice-glint', 'rgba(255,255,255,0.8)'),
    };
  };
  recolor();
  new MutationObserver(recolor).observe(root, { attributes: true, attributeFilter: ['data-scheme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);

  // ---- Covers and their caps --------------------------------------------
  const caps: Cap[] = [...document.querySelectorAll<HTMLElement>('.card .cover')].map((el) => {
    const h = new Float32Array(N), lump = new Float32Array(N);
    for (let i = 0; i < N; i++) { h[i] = 2 + Math.random() * 1.2; lump[i] = Math.random(); }   // a dusting already there
    for (let k = 0; k < 10; k++) for (let i = 1; i < N - 1; i++) lump[i] = (lump[i - 1] + lump[i] + lump[i + 1]) / 3;
    return { el, h, lump, rect: null, prevLeft: null, vx: 0, pvx: 0, sv: 0, ice: null };
  });
  let origin = { x: 0, y: 0 };
  const measure = (dt: number) => {
    const o = canvas.getBoundingClientRect(); origin = { x: o.left, y: o.top };
    for (const c of caps) {
      const r = c.el.getBoundingClientRect();
      if (r.width < 20 || r.bottom < o.top - 50 || r.top > o.bottom + 50 || r.right < -50 || r.left > innerWidth + 50 || getComputedStyle(c.el).visibility === 'hidden') { c.rect = null; c.prevLeft = null; c.vx = c.pvx = c.sv = 0; continue; }
      const rad = Math.min(parseFloat(getComputedStyle(c.el).borderTopLeftRadius) || 0, r.width / 2);
      c.rect = { left: r.left - o.left, top: r.top - o.top, width: r.width, height: r.height, rad };
      c.vx = c.prevLeft === null || !dt ? 0 : (r.left - c.prevLeft) / dt * 0.3 + c.vx * 0.7;
      c.prevLeft = r.left;
    }
  };
  const uOf = (c: Cap, x: number) => (x - c.rect!.left) / c.rect!.width;
  const edgeY = (c: Cap, u: number) => {   // the cover's top edge (its rounded corners too)
    const { top, width, rad } = c.rect!;
    const d = Math.min(u, 1 - u) * width;
    if (d >= rad) return top;
    const k = rad - Math.max(d, 0);
    return top + rad - Math.sqrt(Math.max(rad * rad - k * k, 0));
  };
  const room = (c: Cap, u: number) => {   // snow slides off the curve of a corner
    const { width, rad } = c.rect!;
    const t = Math.min(1, Math.max(0, (Math.min(u, 1 - u) * width) / Math.max(rad, 1)));
    return HMAX * (0.1 + 0.9 * t * t);
  };
  const heightAt = (c: Cap, u: number) => {
    const f = Math.min(N - 1, Math.max(0, u * (N - 1))), i = Math.floor(f), t = f - i;
    const h = c.h[i] * (1 - t) + c.h[Math.min(N - 1, i + 1)] * t;
    return Math.min(h, room(c, u));
  };
  const surfY = (c: Cap, u: number) => edgeY(c, u) - heightAt(c, u);
  // Add (or take) snow around u: an area in px², spread like a small heap.
  const deposit = (c: Cap, u: number, area: number, sigmaPx = 4) => {
    const colW = c.rect!.width / (N - 1), s = Math.max(1, sigmaPx / colW), i0 = Math.round(u * (N - 1));
    const span = Math.ceil(s * 2.5); let wsum = 0;
    for (let j = -span; j <= span; j++) wsum += Math.exp(-(j * j) / (2 * s * s));
    for (let j = -span; j <= span; j++) {
      const i = i0 + j; if (i < 0 || i >= N) continue;
      const add = (area / colW) * Math.exp(-(j * j) / (2 * s * s)) / wsum;
      c.h[i] = Math.max(0, Math.min(room(c, i / (N - 1)) * 1.05, c.h[i] + add));
    }
  };
  const take = (c: Cap, x: number, radius: number, frac: number) => {   // returns the area removed
    const colW = c.rect!.width / (N - 1); let got = 0;
    const i0 = Math.round(uOf(c, x) * (N - 1)), span = Math.ceil(radius / colW);
    for (let j = -span; j <= span; j++) {
      const i = i0 + j; if (i < 0 || i >= N) continue;
      const fall = 1 - Math.abs(j) / (span + 1);
      const dh = Math.min(c.h[i], room(c, i / (N - 1))) * frac * fall;
      c.h[i] -= dh; got += dh * colW;
    }
    return got;
  };
  const settle = (c: Cap) => {   // no cliffs: snow slumps to a soft slope
    const lim = 0.45 * (c.rect!.width / (N - 1));
    for (let i = 0; i < N - 1; i++) {
      const d = c.h[i] - c.h[i + 1];
      if (d > lim) { const m = (d - lim) / 2; c.h[i] -= m; c.h[i + 1] += m; } else if (-d > lim) { const m = (-d - lim) / 2; c.h[i + 1] -= m; c.h[i] += m; }
    }
  };
  const capAt = (x: number, y: number, pad = 10) => {
    for (const c of caps) {
      if (!c.rect) continue;
      const u = uOf(c, x); if (u < 0 || u > 1) continue;
      const s = surfY(c, u), e = edgeY(c, u);
      if (y > s - pad && y < e + 16 && heightAt(c, u) > 0.6) return c;   // into the cover a little: a hovered one lifts under the pointer
    }
    return null;
  };

  // ---- Icicles -------------------------------------------------------------
  // Along the straight part of a cover's bottom edge. Over the project's name
  // they stay short enough to clear the text.
  const makeIcicles = (c: Cap) => {
    const r = c.rect!, list: Icicle[] = [];
    const label = c.el.closest('.card')?.querySelector('.label');
    let l0 = 2, l1 = 2, gap = ICE_MAX;
    if (label) {
      const range = document.createRange(); range.selectNodeContents(label);
      const t = range.getBoundingClientRect();
      if (t.width) {
        l0 = (t.left - origin.x - r.left) / r.width; l1 = (t.right - origin.x - r.left) / r.width;
        gap = t.top - origin.y - (r.top + r.height);
      }
    }
    for (let x = r.rad + 4 + Math.random() * 10; x < r.width - r.rad - 4; x += 9 + Math.random() * 28) {
      const u = x / r.width, overText = u > l0 - 0.03 && u < l1 + 0.03;
      const long = ICE_MAX * (0.25 + Math.random() ** 1.6 * 0.75);
      const max = overText ? Math.min(long, Math.max(3, gap + 2)) : long;
      list.push({ u, len: 0, max, rate: max / (25 + Math.random() * 45), w: (phone ? 2 : 3) + Math.random() * (phone ? 2 : 3.5), bend: (Math.random() - 0.5) * 1.6, drip: 3 + Math.random() * 8 });
    }
    c.ice = list;
  };
  const bottomOf = (c: Cap) => c.rect!.top + c.rect!.height;

  // ---- Flakes, falling snow and ice --------------------------------------
  let W = 0, H = 0, dpr = 1;
  let flakes: Flake[] = [];
  const bits: Bit[] = [];
  const shards: Shard[] = [];
  let wind = 0, lift = 0, clock = 0;
  let lastScroll = scrollY, scrollV = 0;
  const band = () => {   // flakes fall to just past the highest cover on screen
    let top = Infinity;
    for (const c of caps) if (c.rect && c.rect.top > 40) top = Math.min(top, c.rect.top);
    return Math.min(H, Number.isFinite(top) ? top + 30 : 240);
  };
  const flake = (y?: number): Flake => {
    const r = 0.8 + Math.random() ** 2 * 2.2;
    return { x: Math.random() * W, y: y ?? Math.random() * band(), r, v: 12 + r * 9 + Math.random() * 6, a: 0.35 + Math.random() * 0.5, sway: 6 + Math.random() * 14, phase: Math.random() * Math.PI * 2 };
  };
  const size = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const want = Math.round(W / (phone ? 18 : 24));
    while (flakes.length < want) flakes.push(flake());
    flakes.length = want;
  };
  // Puffs of snow (brushed off) and clumps that fall away (spilled, shattered ice).
  const spray = (x: number, y: number, n: number, vx = 0, vy = -150, spread = 160, life = 0.5, ice = false) => {
    for (let k = 0; k < n && bits.length < 500; k++) {
      const max = life + Math.random() * 0.6;
      bits.push({ x: x + (Math.random() - 0.5) * 6, y, vx: vx + (Math.random() - 0.5) * spread, vy: vy - Math.random() * spread * 0.8, r: (ice ? 0.5 : 0.7) + Math.random() * (ice ? 1.1 : 1.6), life: max, max, ice });
    }
  };
  const snap = (c: Cap, ic: Icicle, vx = 0, vy = 0) => {
    if (ic.len < 2.5) return;
    const x = c.rect!.left + ic.u * c.rect!.width, y = bottomOf(c);
    shards.push({ x, y, vx: c.vx + vx * 0.25, vy: Math.max(0, vy * 0.15), len: ic.len, w: ic.w, bend: ic.bend, rot: 0, vr: (Math.random() - 0.5) * 3 + vx * 0.004, floor: y + (phone ? 14 + Math.random() * 16 : 45 + Math.random() * 70) });
    spray(x, y + 1, 3, c.vx, -40, 60, 0.3, true);
    ic.len *= 0.12;
    ic.rate *= 0.8;   // a little slower to come back each time
  };
  // Slide a cap's snow along its cover by dx px; what goes past the end, or
  // piles higher than the corner can hold, falls off.
  const tmp = new Float32Array(N);
  const slide = (c: Cap, dx: number) => {
    const r = c.rect!, colW = r.width / (N - 1), s = dx / colW;
    for (let i = 0; i < N; i++) {
      const src = i - s, i0 = Math.floor(src), t = src - i0;
      const a = i0 >= 0 && i0 < N ? c.h[i0] : 0, b = i0 + 1 >= 0 && i0 + 1 < N ? c.h[i0 + 1] : 0;
      tmp[i] = a * (1 - t) + b * t;
    }
    let before = 0, after = 0;
    for (let i = 0; i < N; i++) before += c.h[i];
    let spillAt = -1, spilled = 0;
    for (let i = 0; i < N; i++) {
      const lim = room(c, i / (N - 1)) * 1.05;
      if (tmp[i] > lim) { spilled += tmp[i] - lim; tmp[i] = lim; spillAt = i; }
      c.h[i] = tmp[i]; after += tmp[i];
    }
    spilled = Math.max(spilled, before - after) * colW;   // px²
    if (spilled > 0.5) {
      const i = spillAt >= 0 ? spillAt : dx > 0 ? N - 1 : 0, u = i / (N - 1);
      const n = Math.min(12, Math.floor(spilled / 4 + Math.random()));
      spray(r.left + u * r.width, surfY(c, u), n, c.sv, -30, 70, 1.6);
    }
  };

  // ---- Input: wipe the snow, snap the icicles ------------------------------
  let last: { x: number; y: number; t: number } | null = null;
  const sweepIce = (a: { x: number; y: number }, b: { x: number; y: number }, vx: number, vy: number) => {
    const steps = Math.min(80, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3));
    for (const c of caps) {
      if (!c.rect || !c.ice) continue;
      const y0 = bottomOf(c), { left, width } = c.rect;
      if ((a.y < y0 - 4 && b.y < y0 - 4) || (a.y > y0 + ICE_MAX + 4 && b.y > y0 + ICE_MAX + 4)) continue;
      if (Math.max(a.x, b.x) < left || Math.min(a.x, b.x) > left + width) continue;
      for (let k = 0; k <= steps; k++) {
        const t = k / Math.max(1, steps), x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
        if (y < y0 - 3) continue;
        for (const ic of c.ice) if (ic.len > 2.5 && y < y0 + ic.len + 3 && Math.abs(x - (left + ic.u * width)) < ic.w / 2 + 3) snap(c, ic, vx, vy);
      }
    }
  };
  const move = (cx: number, cy: number, t: number) => {
    const p = { x: cx - origin.x, y: cy - origin.y }, prev = last;
    const vx = prev ? (p.x - prev.x) / Math.max(1, t - prev.t) * 1000 : 0, vy = prev ? (p.y - prev.y) / Math.max(1, t - prev.t) * 1000 : 0;
    last = { ...p, t };
    const speed = Math.hypot(vx, vy);
    if (prev && speed > 120) sweepIce(prev, p, vx, vy);
    // Wipe the cap the pointer passes through.
    const c = capAt(p.x, p.y, 8);
    if (c && speed > 40) {
      const got = take(c, p.x, phone ? 14 : 16, Math.min(0.9, 0.12 + speed / 1600));
      if (got > 1) spray(p.x, surfY(c, uOf(c, p.x)), Math.min(14, Math.ceil(got / 6)), vx * 0.35, -120 - Math.random() * 120, 120);
    }
  };
  // Mouse: hovering wipes. Touch: a finger dragged through it does; touch events keep coming while
  // the page scrolls, where pointer events are cancelled.
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') move(e.clientX, e.clientY, e.timeStamp); }, { passive: true });
  addEventListener('touchstart', () => { last = null; }, { passive: true });
  addEventListener('touchmove', (e) => { const q = e.touches[0]; if (q) move(q.clientX, q.clientY, e.timeStamp); }, { passive: true });

  // ---- The frame ----------------------------------------------------------
  const step = (dt: number) => {
    measure(dt);
    clock += dt;
    const bottom = band();
    // The air moves with the row (desktop) or against the scroll (phones).
    let rowV = 0, seen = 0;
    for (const c of caps) if (c.rect) { rowV += c.vx; seen++; }
    rowV = seen ? rowV / seen : 0;
    if (dt) { scrollV = scrollV * 0.7 + ((scrollY - lastScroll) / dt) * 0.3; lastScroll = scrollY; }
    const ease = Math.min(1, dt * 2.5);
    wind += (Math.max(-520, Math.min(520, rowV * 0.9)) - wind) * ease;
    lift += (Math.max(-300, Math.min(300, scrollV * 0.3)) - lift) * ease;
    // Flakes: fall, sway, drift, and settle where they meet a cap.
    for (const f of flakes) {
      const y0 = f.y;
      f.y += (f.v + lift) * dt; f.phase += dt * 0.8;
      f.x += wind * dt * (1.3 - f.r * 0.15);
      if (f.x < -30) f.x += W + 60; else if (f.x > W + 30) f.x -= W + 60;
      const x = f.x + Math.sin(f.phase) * f.sway;
      let landed = false;
      for (const c of caps) {
        if (!c.rect) continue;
        const u = uOf(c, x); if (u < 0 || u > 1) continue;
        const s = surfY(c, u);
        if (y0 <= s && f.y >= s) { deposit(c, u, f.r * f.r * 16, 6); landed = true; break; }
      }
      if (landed || f.y > bottom + 60) Object.assign(f, flake(-f.r - Math.random() * 30));
      else if (f.y < -40) Object.assign(f, flake(bottom * Math.random()));
    }
    for (const c of caps) {
      if (!c.rect) continue;
      // Inertia: the snow is carried along by friction, which can only speed
      // it up or slow it down so fast; start or stop the row more sharply and
      // it slides the other way across the cover (and off the end).
      if (dt) {
        const a = (c.vx - c.pvx) / dt; c.pvx = c.vx;
        const f = GRIP * dt, d = c.vx - c.sv;
        c.sv += Math.max(-f, Math.min(f, d));
        const rel = Math.max(-500, Math.min(500, c.sv - c.vx)); c.sv = c.vx + rel;
        if (Math.abs(rel) > 2) slide(c, rel * dt);
        // A hard jolt shakes icicles loose.
        if (Math.abs(a) > 7000 && c.ice) for (const ic of c.ice) if (ic.len > 6 && Math.random() < 0.3) snap(c, ic, -a * 0.02, 0);
      }
      // Moving fast, the air lifts loose snow off the top in little gusts.
      const gust = Math.abs(c.vx) - 220;
      if (gust > 0 && Math.random() < Math.min(0.6, gust / 900)) {
        const u = 0.1 + Math.random() * 0.8, got = take(c, c.rect.left + u * c.rect.width, 10, Math.min(0.12, gust / 6000));
        if (got > 0.6) spray(c.rect.left + u * c.rect.width, surfY(c, u), Math.min(6, Math.ceil(got / 3)), -c.vx * 0.15 + c.vx, -60, 90, 0.6);
      }
      settle(c);
      // Icicles grow while there's snow up top to melt and run down.
      if (!c.ice) makeIcicles(c);
      if (clock > ICE_DELAY) {
        let fill = 0; for (let i = 0; i < N; i += 8) fill += c.h[i]; fill /= N / 8 * HMAX * 0.4;
        const feed = Math.min(1, 0.35 + fill);
        for (const ic of c.ice!) {
          if (ic.len < ic.max) ic.len = Math.min(ic.max, ic.len + ic.rate * feed * dt);
          if (ic.len > 6 && (ic.drip -= dt) <= 0) {
            ic.drip = 5 + Math.random() * 9;
            bits.push({ x: c.rect.left + ic.u * c.rect.width + ic.bend, y: bottomOf(c) + ic.len, vx: 0, vy: 30, r: 0.9, life: 0.7, max: 0.7, ice: true });
          }
        }
      }
    }
    // Falling snow and drips.
    for (let k = bits.length - 1; k >= 0; k--) {
      const q = bits[k]; q.vy += G * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt;
      if (q.life <= 0 || q.y > H + 20) bits.splice(k, 1);
    }
    // Snapped icicles: tumble down and shatter.
    for (let k = shards.length - 1; k >= 0; k--) {
      const s = shards[k];
      s.vy += G * dt; s.vx *= 1 - dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt;
      if (s.y > s.floor || s.y > H) {
        const n = Math.round(4 + s.len / 2.5);
        for (let j = 0; j < n; j++) spray(s.x + Math.sin(s.rot) * -s.len * Math.random(), Math.min(s.y, H - 2), 1, s.vx * 0.2, -90 - Math.random() * 160, 220, 0.35, true);
        shards.splice(k, 1);
      }
    }
  };

  const drawCap = (c: Cap) => {
    const { left, width } = c.rect!;
    const pts: [number, number][] = [];
    let any = false;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), h = Math.min(c.h[i], room(c, u));
      if (h > 0.4) any = true;
      pts.push([left + u * width, edgeY(c, u) - h - (h > 2 ? (c.lump[i] - 0.5) * 2.5 : 0)]);
    }
    if (!any) return;
    // Soft shadow on the cover just under the snow.
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < N; i++) { const u = i / (N - 1); ctx.lineTo(left + u * width, edgeY(c, u) + 1.5); }
    ctx.strokeStyle = col.shadow; ctx.lineWidth = 3; ctx.filter = 'blur(2px)'; ctx.stroke();
    ctx.restore();
    // The cap: its lumpy top, back along the cover's edge.
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < N - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); }
    ctx.lineTo(pts[N - 1][0], pts[N - 1][1]);
    for (let i = N - 1; i >= 0; i--) { const u = i / (N - 1); ctx.lineTo(left + u * width, edgeY(c, u) + 1.2); }
    ctx.closePath();
    const top = c.rect!.top - HMAX, g = ctx.createLinearGradient(0, top, 0, c.rect!.top + 2);
    g.addColorStop(0, col.cap); g.addColorStop(1, col.shade);
    ctx.fillStyle = g; ctx.fill();
    // A fine edge so it reads against the page.
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < N - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); }
    ctx.strokeStyle = col.edge; ctx.lineWidth = 0.75; ctx.stroke();
  };
  // An icicle hanging from (x, y): a tapered drop, snow-white at the root,
  // clear ice at the tip, with a glint down one side.
  const drawIcicle = (x: number, y: number, len: number, w: number, bend: number, rot = 0) => {
    ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-w / 2, -0.5);
    ctx.quadraticCurveTo(-w * 0.32 + bend * 0.3, len * 0.55, bend, len);
    ctx.quadraticCurveTo(w * 0.36 + bend * 0.3, len * 0.5, w / 2, -0.5);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, col.cap); g.addColorStop(0.35, col.ice); g.addColorStop(1, col.ice);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = col.edge; ctx.lineWidth = 0.6; ctx.stroke();
    if (len > 5) {
      ctx.beginPath(); ctx.moveTo(-w * 0.12, 1.5); ctx.quadraticCurveTo(-w * 0.1 + bend * 0.25, len * 0.4, bend * 0.6, len * 0.7);
      ctx.strokeStyle = col.glint; ctx.lineWidth = 0.7; ctx.stroke();
    }
    ctx.restore();
  };
  const drawIce = (c: Cap) => {
    const { left, width, rad } = c.rect!, y = bottomOf(c);
    let grown = 0;
    for (const ic of c.ice!) grown = Math.max(grown, ic.len);
    if (grown < 0.5) return;
    // A rim of frost along the edge they hang from.
    ctx.globalAlpha = Math.min(1, grown / 6) * 0.9;
    ctx.beginPath(); ctx.moveTo(left + rad * 0.7, y); ctx.lineTo(left + width - rad * 0.7, y);
    ctx.strokeStyle = col.cap; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.stroke();
    ctx.globalAlpha = 1;
    for (const ic of c.ice!) if (ic.len > 0.8) drawIcicle(left + ic.u * width, y, ic.len, Math.min(ic.w, 1 + ic.len * 0.35), ic.bend * Math.min(1, ic.len / 10));
  };

  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const bottom = band();
    ctx.fillStyle = col.flake;
    for (const f of flakes) {
      ctx.globalAlpha = f.a * Math.max(0, Math.min(1, 1 - (f.y - bottom) / 60));
      ctx.beginPath(); ctx.arc(f.x + Math.sin(f.phase) * f.sway, f.y, f.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const c of caps) if (c.rect) { drawCap(c); if (c.ice) drawIce(c); }
    for (const s of shards) drawIcicle(s.x, s.y, s.len, Math.min(s.w, 1 + s.len * 0.35), s.bend, s.rot);
    for (const q of bits) {
      ctx.globalAlpha = Math.max(0, Math.min(1, q.life / Math.min(q.max, 0.5)));
      ctx.fillStyle = q.ice ? col.ice : col.cap;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  // The row moves its covers in its own animation frame, which can run after
  // this one: redraw then, on where they are now, or the snow trails a frame behind.
  const follow = () => {
    if (!raf) return;
    const o = canvas.getBoundingClientRect(); origin = { x: o.left, y: o.top };
    for (const c of caps) {
      if (!c.rect) continue;
      const r = c.el.getBoundingClientRect();
      c.rect.left = r.left - o.left; c.rect.top = r.top - o.top; c.rect.width = r.width; c.rect.height = r.height;
    }
    draw();
  };
  addEventListener('work:frame', follow);
  let lastT = 0, raf = 0;
  const frame = (t: number) => {
    const dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0); lastT = t;
    step(dt); draw();
    raf = requestAnimationFrame(frame);
  };
  const run = () => { if (!raf && !document.hidden) { lastT = 0; raf = requestAnimationFrame(frame); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : run()));
  addEventListener('resize', size);
  // In after the covers have slid in, so it never competes with the entrance.
  let started = false;
  const start = () => { if (started) return; started = true; size(); run(); requestAnimationFrame(() => canvas.classList.add('on')); };
  addEventListener('work:entered', start, { once: true });
  setTimeout(start, 4000);
}
