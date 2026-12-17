// The holiday snowfall (Snow.astro): a few soft flakes drifting down the top
// of the page. One 2D canvas, a few dozen dots; it only draws while the tab is
// visible, and not at all for visitors who ask for reduced motion.

const inSeason = (d: Date) => (d.getMonth() === 11 && d.getDate() >= 12) || (d.getMonth() === 0 && d.getDate() <= 2);

interface Flake { x: number; y: number; r: number; v: number; a: number; sway: number; phase: number }

export function mountSnow(canvas: HTMLCanvasElement | null) {
  if (!canvas) return;
  const force = new URLSearchParams(location.search).get('snow');
  if (force === '0' || (force !== '1' && !inSeason(new Date()))) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.hidden = false;

  const root = document.documentElement;
  const css = () => getComputedStyle(root);
  let color = css().getPropertyValue('--color-snow').trim() || '#fff';
  let w = 0, h = 0, dpr = 1;
  let flakes: Flake[] = [];
  const make = (y?: number): Flake => {
    const r = 0.8 + Math.random() ** 2 * 2.2;   // mostly small, a few bigger (nearer) ones
    return {
      x: Math.random() * w, y: y ?? Math.random() * h,
      r, v: 10 + r * 9 + Math.random() * 6,        // px/s: the bigger, the faster (depth)
      a: 0.35 + Math.random() * 0.5,
      sway: 6 + Math.random() * 14, phase: Math.random() * Math.PI * 2,
    };
  };
  const size = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const want = Math.round(w / (root.classList.contains('mobile') ? 18 : 26));
    while (flakes.length < want) flakes.push(make());
    flakes.length = want;
  };
  size();
  addEventListener('resize', size);
  // Light/dark: the flake colour comes from tokens.css.
  const recolor = () => { color = css().getPropertyValue('--color-snow').trim() || color; };
  new MutationObserver(recolor).observe(root, { attributes: true, attributeFilter: ['data-scheme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);

  let last = 0, raf = 0;
  const frame = (t: number) => {
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    for (const f of flakes) {
      f.y += f.v * dt; f.phase += dt * 0.8;
      if (f.y - f.r > h) Object.assign(f, make(-f.r - Math.random() * 20));
      const x = f.x + Math.sin(f.phase) * f.sway;
      ctx.globalAlpha = f.a;
      ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  };
  const run = () => { if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : run()));
  // In after the covers have slid in, so it never competes with the entrance.
  const start = () => { run(); requestAnimationFrame(() => canvas.classList.add('on')); };
  addEventListener('work:entered', start, { once: true });
  setTimeout(start, 4000);
}
