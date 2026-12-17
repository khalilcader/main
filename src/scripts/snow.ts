// The holiday snowfall (Snow.astro). Flakes drift down the top of the page and
// settle on the covers' top edges, building into little caps. Sweep the cursor
// through a cap to brush it off; press on one and drag to pack a snowball (it
// grows as it rolls through more snow), then throw it: soft, it sits on a
// cover (stack three for a snowman); hard, it splats. Flicking the row fast
// shakes the snow off. Phones: the snow settles, and a touch brushes it off.
//
// One canvas over the covers (under the header), pointer-events none; all
// input is read on window. Nothing at all for reduced motion; paused in a
// background tab. Dec 12 to Jan 2 by the visitor's date; ?snow=1 / ?snow=0.

const inSeason = (d: Date) => (d.getMonth() === 11 && d.getDate() >= 12) || (d.getMonth() === 0 && d.getDate() <= 2);

const N = 160;            // cap columns per cover
const G = 1500;           // gravity for snowballs and spray, px/s²
const BALL_MAX = 28;      // px radius
const REST_SPEED = 820;   // a snowball landing slower than this sits; faster, it splats

interface Flake { x: number; y: number; r: number; v: number; a: number; sway: number; phase: number }
interface Bit { x: number; y: number; vx: number; vy: number; r: number; life: number; max: number }
interface Rect { left: number; top: number; width: number; height: number; rad: number }
interface Cap { el: HTMLElement; h: Float32Array; lump: Float32Array; rect: Rect | null; prevLeft: number | null; vx: number }
interface Ball {
  x: number; y: number; vx: number; vy: number; r: number;
  state: 'held' | 'flying' | 'resting';
  cap?: Cap; u?: number; on?: Ball; off?: number;
}
interface Splat { cap: Cap; u: number; v: number; r: number; life: number; seed: number }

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
  const HMAX = phone ? 9 : 14;   // tallest a cap gets, px

  // Colours (tokens.css), refreshed with the theme.
  let col = { flake: '#fff', cap: '#fff', shade: '#e3eaf4', edge: 'rgba(0,0,0,0.2)', shadow: 'rgba(0,0,0,0.15)' };
  const recolor = () => {
    const s = getComputedStyle(root), v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
    col = { flake: v('--color-snow', '#fff'), cap: v('--color-snow-cap', '#fff'), shade: v('--color-snow-shade', '#e3eaf4'), edge: v('--color-snow-edge', 'rgba(0,0,0,0.2)'), shadow: v('--color-snow-shadow', 'rgba(0,0,0,0.15)') };
  };
  recolor();
  new MutationObserver(recolor).observe(root, { attributes: true, attributeFilter: ['data-scheme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);

  // ---- Covers and their caps --------------------------------------------
  const caps: Cap[] = [...document.querySelectorAll<HTMLElement>('.card .cover')].map((el) => {
    const h = new Float32Array(N), lump = new Float32Array(N);
    for (let i = 0; i < N; i++) { h[i] = 2 + Math.random() * 1.2; lump[i] = Math.random(); }   // a dusting already there
    for (let k = 0; k < 10; k++) for (let i = 1; i < N - 1; i++) lump[i] = (lump[i - 1] + lump[i] + lump[i + 1]) / 3;
    return { el, h, lump, rect: null, prevLeft: null, vx: 0 };
  });
  let origin = { x: 0, y: 0 };
  const measure = (dt: number) => {
    const o = canvas.getBoundingClientRect(); origin = { x: o.left, y: o.top };
    for (const c of caps) {
      const r = c.el.getBoundingClientRect();
      if (r.width < 20 || r.bottom < o.top - 50 || r.top > o.bottom + 50 || r.right < -50 || r.left > innerWidth + 50 || getComputedStyle(c.el).visibility === 'hidden') { c.rect = null; c.prevLeft = null; continue; }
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

  // ---- Flakes, spray, snowballs, splats ---------------------------------
  let W = 0, H = 0, dpr = 1;
  let flakes: Flake[] = [];
  const bits: Bit[] = [];
  const balls: Ball[] = [];
  const splats: Splat[] = [];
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
  const spray = (x: number, y: number, n: number, vx = 0, vy = -150, spread = 160) => {
    for (let k = 0; k < n && bits.length < 400; k++) {
      const max = 0.5 + Math.random() * 0.6;
      bits.push({ x: x + (Math.random() - 0.5) * 6, y, vx: vx + (Math.random() - 0.5) * spread, vy: vy - Math.random() * spread * 0.8, r: 0.7 + Math.random() * 1.6, life: max, max });
    }
  };

  // ---- Input (desktop: brush, pack, throw; phones: brush) ----------------
  let held: Ball | null = null, swallowClick = false;
  const samples: [number, number, number][] = [];
  let last: { x: number; y: number; t: number } | null = null;
  const local = (e: PointerEvent) => ({ x: e.clientX - origin.x, y: e.clientY - origin.y });
  const ballAt = (x: number, y: number) => balls.find((b) => b.state === 'resting' && Math.hypot(b.x - x, b.y - y) < b.r + 4) || null;

  const move = (cx: number, cy: number, t: number) => {
    const p = { x: cx - origin.x, y: cy - origin.y };
    const vx = last ? (p.x - last.x) / Math.max(1, t - last.t) * 1000 : 0, vy = last ? (p.y - last.y) / Math.max(1, t - last.t) * 1000 : 0;
    last = { ...p, t };
    if (held) {
      samples.push([p.x, p.y, t]); if (samples.length > 8) samples.shift();
      held.x = p.x; held.y = p.y;
      return;
    }
    const speed = Math.hypot(vx, vy);
    // Knock a sitting snowball off.
    const b = ballAt(p.x, p.y);
    if (b && speed > 500 && !balls.some((o) => o.on === b)) { b.state = 'flying'; b.cap = undefined; b.on = undefined; b.vx = vx * 0.6; b.vy = Math.min(vy * 0.6, -200); }
    // Brush the cap the pointer passes through.
    const c = capAt(p.x, p.y, 8);
    if (c && speed > 40) {
      const got = take(c, p.x, phone ? 14 : 16, Math.min(0.9, 0.12 + speed / 1600));
      if (got > 1) spray(p.x, surfY(c, uOf(c, p.x)), Math.min(14, Math.ceil(got / 6)), vx * 0.35, -120 - Math.random() * 120, 120);
    }
    root.classList.toggle('snow-grab', !phone && (!!capAt(p.x, p.y, 8) || !!ballAt(p.x, p.y)));
  };
  // Mouse: hovering brushes. Touch: a finger dragged through it does; touch events keep coming while
  // the page scrolls, where pointer events are cancelled.
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') move(e.clientX, e.clientY, e.timeStamp); }, { passive: true });
  addEventListener('touchstart', () => { last = null; }, { passive: true });
  addEventListener('touchmove', (e) => { const q = e.touches[0]; if (q) move(q.clientX, q.clientY, e.timeStamp); }, { passive: true });

  if (!phone) {
    addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.pointerType !== 'mouse') return;
      const p = local(e);
      const sitting = ballAt(p.x, p.y);
      const c = sitting ? null : capAt(p.x, p.y, 8);
      if (!sitting && !c) return;
      // The press is the snow's, not the cover's: no tap, no drag of the row.
      e.preventDefault(); e.stopPropagation(); swallowClick = true;
      if (sitting) {
        for (const o of balls) if (o.on === sitting) { o.state = 'flying'; o.on = undefined; o.vx = 0; o.vy = 0; }
        sitting.state = 'held'; sitting.cap = undefined; sitting.on = undefined; held = sitting;
      } else {
        const got = take(c!, p.x, 14, 0.8);
        held = { x: p.x, y: p.y, vx: 0, vy: 0, r: Math.max(5, Math.min(12, Math.sqrt(got / Math.PI) * 1.4)), state: 'held' };
        balls.push(held);
        spray(p.x, p.y, 6, 0, -80, 80);
      }
      samples.length = 0; samples.push([p.x, p.y, e.timeStamp]);
      root.classList.add('snow-grabbing');
    }, { capture: true });
    addEventListener('pointerup', (e) => {
      if (!held) return;
      e.stopPropagation();
      const now = e.timeStamp, s = samples.filter((q) => now - q[2] < 90);
      const a = s[0], z = s[s.length - 1];   // held still before letting go: it just drops
      const dt = Math.max(16, (z?.[2] ?? now) - (a?.[2] ?? now));
      held.vx = a && z ? Math.max(-2600, Math.min(2600, (z[0] - a[0]) / dt * 1000)) : 0;
      held.vy = a && z ? Math.max(-2600, Math.min(2600, (z[1] - a[1]) / dt * 1000)) : 0;
      held.state = 'flying'; held = null;
      root.classList.remove('snow-grabbing');
    }, { capture: true });
    addEventListener('click', (e) => { if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); } }, { capture: true });
  }

  // ---- The frame ----------------------------------------------------------
  const restOn = (b: Ball, c: Cap, u: number) => {
    // Onto another sitting ball (a snowman), or the cap itself.
    const base = balls.find((o) => o !== b && o.state === 'resting' && o.cap === c && !balls.some((p) => p.on === o) && Math.abs(o.x - b.x) < o.r * 0.9);
    b.state = 'resting'; b.vx = b.vy = 0;
    if (base) { b.on = base; b.off = Math.max(-base.r * 0.3, Math.min(base.r * 0.3, b.x - base.x)); b.r = Math.min(b.r, base.r * 0.85); b.cap = c; }
    else { b.cap = c; b.u = u; }
  };
  const step = (dt: number) => {
    measure(dt);
    const bottom = band();
    // Flakes: fall, sway, and settle where they meet a cap.
    for (const f of flakes) {
      const y0 = f.y;
      f.y += f.v * dt; f.phase += dt * 0.8;
      const x = f.x + Math.sin(f.phase) * f.sway;
      let landed = false;
      for (const c of caps) {
        if (!c.rect) continue;
        const u = uOf(c, x); if (u < 0 || u > 1) continue;
        const s = surfY(c, u);
        if (y0 <= s && f.y >= s) { deposit(c, u, f.r * f.r * 16, 6); landed = true; break; }
      }
      if (landed || f.y > bottom + 60) Object.assign(f, flake(-f.r - Math.random() * 30));
    }
    for (const c of caps) if (c.rect) {
      settle(c);
      // Shaken: a cover flicked fast sheds its snow.
      if (Math.abs(c.vx) > 1400) {
        for (let k = 0; k < 4; k++) {
          const u = Math.random(), got = take(c, c.rect.left + u * c.rect.width, 10, 0.25);
          if (got > 0.5) spray(c.rect.left + u * c.rect.width, surfY(c, u), 2, c.vx * 0.25, -60, 90);
        }
        for (const b of balls) if (b.state === 'resting' && b.cap === c) { b.state = 'flying'; b.on = undefined; b.cap = undefined; b.vx = c.vx * 0.5; b.vy = -250; }
      }
    }
    // Spray.
    for (let k = bits.length - 1; k >= 0; k--) {
      const q = bits[k]; q.vy += G * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt;
      if (q.life <= 0 || q.y > H + 20) bits.splice(k, 1);
    }
    // Snowballs.
    for (let k = balls.length - 1; k >= 0; k--) {
      const b = balls[k];
      if (b.state === 'held') {
        // Rolled through a cap, it picks up more.
        for (const c of caps) {
          if (!c.rect) continue;
          const u = uOf(c, b.x); if (u < 0 || u > 1) continue;
          if (b.y + b.r > surfY(c, u) - 2 && b.y - b.r < edgeY(c, u) + 14) {
            const got = take(c, b.x, b.r, Math.min(0.5, dt * 6));
            b.r = Math.min(BALL_MAX, Math.sqrt(b.r * b.r + got / Math.PI * 0.8));
          }
        }
        continue;
      }
      if (b.state === 'resting') {
        if (b.on) {
          if (!balls.includes(b.on) || b.on.state !== 'resting') { b.state = 'flying'; b.on = undefined; continue; }
          b.x = b.on.x + (b.off || 0); b.y = b.on.y - b.on.r - b.r * 0.8;
        } else if (b.cap?.rect) {
          b.x = b.cap.rect.left + b.u! * b.cap.rect.width; b.y = surfY(b.cap, b.u!) - b.r * 0.9;
        }
        continue;
      }
      // Flying.
      const px = b.x, py = b.y;
      b.vy += G * dt; b.vx *= 1 - 0.2 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      let done = false;
      for (const c of caps) {
        if (!c.rect) continue;
        const u = uOf(c, b.x);
        const inside = u >= 0 && u <= 1 && b.y > edgeY(c, u) + b.r * 0.5 && b.y < c.rect.top + c.rect.height;
        if (u >= 0 && u <= 1 && b.vy > 0 && py + b.r <= surfY(c, uOf(c, px) < 0 || uOf(c, px) > 1 ? u : uOf(c, px)) + 2 && b.y + b.r >= surfY(c, u)) {
          const speed = Math.hypot(b.vx, b.vy);
          if (speed < REST_SPEED) { b.y = surfY(c, u) - b.r * 0.9; restOn(b, c, u); }
          else { deposit(c, u, Math.PI * b.r * b.r * 0.6, b.r); spray(b.x, surfY(c, u), Math.round(b.r * 1.5), b.vx * 0.2, -220, 260); balls.splice(k, 1); }
          done = true; break;
        }
        if (inside) {   // straight into the picture: a splat on its face
          splats.push({ cap: c, u, v: (b.y - c.rect.top) / c.rect.height, r: b.r * 1.3, life: 6, seed: Math.random() * 1000 });
          spray(b.x, b.y, Math.round(b.r * 1.6), -b.vx * 0.15, -180, 280);
          balls.splice(k, 1); done = true; break;
        }
      }
      if (!done && (b.y > H + 80 || b.x < -120 || b.x > W + 120)) balls.splice(k, 1);
    }
    for (let k = splats.length - 1; k >= 0; k--) { const s = splats[k]; s.life -= dt; s.v += dt * 0.004; if (s.life <= 0) splats.splice(k, 1); }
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
  const drawBall = (b: Ball) => {
    if (b.state === 'resting') {   // its shadow on the snow
      ctx.beginPath(); ctx.ellipse(b.x, b.y + b.r * 0.92, b.r * 0.85, b.r * 0.22, 0, 0, Math.PI * 2);
      ctx.fillStyle = col.shadow; ctx.fill();
    }
    const g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.1, b.x, b.y, b.r);
    g.addColorStop(0, col.cap); g.addColorStop(0.7, col.cap); g.addColorStop(1, col.shade);
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = col.edge; ctx.lineWidth = 0.75; ctx.stroke();
  };
  const drawSplat = (s: Splat) => {
    const r = s.cap.rect; if (!r) return;
    const x = r.left + s.u * r.width, y = r.top + s.v * r.height;
    ctx.globalAlpha = Math.min(1, s.life / 1.5) * 0.95;
    ctx.fillStyle = col.cap;
    let seed = s.seed; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    ctx.beginPath(); ctx.arc(x, y, s.r * 0.75, 0, Math.PI * 2); ctx.fill();
    for (let k = 0; k < 9; k++) {
      const a = rnd() * Math.PI * 2, d = s.r * (0.6 + rnd() * 0.7);
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, s.r * (0.12 + rnd() * 0.22), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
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
    for (const s of splats) drawSplat(s);
    for (const c of caps) if (c.rect) drawCap(c);
    ctx.fillStyle = col.cap;
    for (const q of bits) { ctx.globalAlpha = Math.max(0, q.life / q.max); ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    for (const b of balls) if (b.state === 'resting' && !b.on) drawBall(b);
    for (const b of balls) if (b.state === 'resting' && b.on) drawBall(b);
    for (const b of balls) if (b.state !== 'resting') drawBall(b);
  };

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
