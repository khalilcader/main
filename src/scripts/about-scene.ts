// The About card's Brooklyn scene, alive: drawn over the painting each frame
// on a canvas (AboutCard.astro), only while the card is open and in view.
//   Day: clouds and mist drifting, gulls circling over the skyline, traffic on
//   the bridge and along the cross street at the end of the block, the crossing
//   signal's hand flashing.
//   Night: the same traffic with its lights, stars twinkling under passing
//   clouds, city and row-house windows going dark and back, the wet road's
//   reflections rippling, a few birds, the flashing hand.
// Nothing loops: each thing keeps its own time, so the scene never visibly repeats.
// Where things are (windows, city lights, stars, the road) is in
// src/data/about-scene.json; the "off" pictures are the paintings with those
// lights switched off (made from the originals).
import data from '../data/about-scene.json';

type Rect = [number, number, number, number];
type Ctx = CanvasRenderingContext2D;
interface Mode { base: HTMLImageElement; off: HTMLImageElement; sky: HTMLImageElement }

const S = 1000;   // the paintings' size
const DECK: [number, number][] = [[467, 569], [613, 545], [643, 540], [830, 506]];   // the bridge deck (both paintings line up)
const TOWER = [613, 643];
const FPS = 30;

// Deterministic random from a seed: each item always behaves the same.
function rnd(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const smooth = (x: number) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

// The crossing signal: steady, then flashing (as before a change) for a spell.
function handOff(t: number) {
  const c = t % 18;
  if (c < 9) return 0;
  const f = (c - 9) % 1;
  return f < 0.5 ? smooth(f / 0.06) * smooth((0.5 - f) / 0.06) : 0;
}
// A light switched off for a spell now and then, each on its own rhythm.
function offAmount(t: number, seed: number, period: number, dur: number, fade: number) {
  const r = rnd(seed); const ph = r() * period; const d = dur * (0.6 + 0.8 * r());
  const c = (t + ph) % period;
  return smooth(c / fade) * smooth((d - c) / fade);
}
function patch(ctx: Ctx, img: CanvasImageSource, [x0, y0, x1, y1]: number[], a: number) {
  if (a <= 0.003) return;
  ctx.globalAlpha = Math.min(1, a);
  ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  ctx.globalAlpha = 1;
}
function glow(ctx: Ctx, x: number, y: number, r: number, col: number[], a: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${col}, ${a})`); g.addColorStop(0.4, `rgba(${col}, ${a * 0.35})`); g.addColorStop(1, `rgba(${col}, 0)`);
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
}
const layer = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Clouds over the open sky only (the sky mask keeps trees, lamp post, buildings
// and skyline in front): pale by day, dusky blue-grey by night, over the stars.
const CLOUD_H = 560;
const cloudLayer = layer(S, CLOUD_H);
function clouds(ctx: Ctx, haze: HTMLImageElement, sky: HTMLImageElement, t: number, night: boolean) {
  const c = cloudLayer.getContext('2d')!;
  c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, S, CLOUD_H);
  // (the card shows the painting from about y 374: the clouds drift between the towers)
  for (const [speed, alpha, sx, sy, y] of [[6, 0.8, 2.6, 0.5, 300], [10, 0.55, 1.8, 0.36, 380]]) {
    const w = haze.width * sx, h = haze.height * sy, x = -((t * speed) % w);
    c.globalAlpha = alpha;
    for (let k = 0; k < 2; k++) c.drawImage(haze, x + k * w, y, w, h);
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = night ? 'rgb(74, 84, 118)' : 'rgb(255, 252, 246)'; c.fillRect(0, 0, S, CLOUD_H);
  c.globalCompositeOperation = 'destination-in';
  c.drawImage(sky, 0, 0, S, CLOUD_H, 0, 0, S, CLOUD_H);
  c.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = night ? 0.5 : 0.7; ctx.drawImage(cloudLayer, 0, 0); ctx.globalAlpha = 1;
}

// By day, two sheets of mist drifting through the skyline and the bridge.
const mistLayer = layer(S, 560);
function mist(ctx: Ctx, haze: HTMLImageElement, t: number) {
  const m = mistLayer.getContext('2d')!;
  m.globalCompositeOperation = 'source-over'; m.clearRect(0, 0, S, 560);
  for (const [speed, alpha, scale, y] of [[14, 0.42, 1.6, 0], [24, 0.32, 1, 90]]) {
    const w = haze.width * scale, h = haze.height * scale, x = -((t * speed) % w);
    m.globalAlpha = alpha;
    for (let k = 0; k < 3; k++) m.drawImage(haze, x + k * w, y - 40, w, h);
  }
  m.globalAlpha = 1;
  m.globalCompositeOperation = 'destination-in';
  const g = m.createLinearGradient(0, 0, 0, 560);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.3, 'rgba(0,0,0,1)'); g.addColorStop(0.75, 'rgba(0,0,0,0.8)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  m.fillStyle = g; m.fillRect(0, 0, S, 560);
  m.globalCompositeOperation = 'source-over';
  ctx.drawImage(mistLayer, 0, 160);
}

// Gulls circling over the skyline, as on a thermal: each on its own tilted loop,
// mostly gliding, a few wingbeats now and then, a touch bigger on the near side.
// A few gulls wheeling over the skyline, as on a thermal: dark silhouettes,
// body and swept wings, mostly gliding with a few wingbeats now and then, each
// on its own wide loop (a little bigger on the near side), always in view.
function bird(ctx: Ctx, x: number, y: number, span: number, flap: number, heading: number) {
  const h = span / 2, tip = -flap * h * 0.5, elbow = -flap * h * 0.18 - h * 0.1;
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(x + side * h * 0.06, y - h * 0.02);
    ctx.quadraticCurveTo(x + side * h * 0.42, y + elbow - h * 0.1, x + side * h, y + tip);           // leading edge
    ctx.quadraticCurveTo(x + side * h * 0.5, y + elbow + h * 0.1, x + side * h * 0.04, y + h * 0.1);   // trailing edge
  }
  ctx.fill();
  ctx.beginPath(); ctx.ellipse(x + heading * h * 0.06, y + h * 0.04, h * 0.2, h * 0.065, 0, 0, 7); ctx.fill();   // body
}
// By day they're drawn small and scaled up, and hazed toward the sky, so they
// come out as soft as the painting (night keeps the earlier, finer ones).
const softLayer = layer(S / 2, 300);
function soft(ctx: Ctx, y0: number, h: number, paint: (c: Ctx) => void, alpha: number) {
  const c = softLayer.getContext('2d')!;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, S / 2, 300);
  c.setTransform(0.5, 0, 0, 0.5, 0, -y0 * 0.5);
  paint(c);
  c.setTransform(1, 0, 0, 1, 0, 0);
  ctx.save(); ctx.globalAlpha = alpha; ctx.filter = 'blur(0.6px)';
  ctx.drawImage(softLayer, 0, 0, S / 2, h / 2, 0, y0, S, h);
  ctx.restore();
}
function birds(ctx: Ctx, t: number, night: boolean) {
  if (night) return nightBirds(ctx, t, true);
  soft(ctx, 360, 160, (c) => dayBirds(c, t), 0.85);
}
function dayBirds(ctx: Ctx, t: number) {
  for (let i = 0; i < 4; i++) {
    const r = rnd(310 + i);
    const cx = 380 + r() * 380, cy = 400 + r() * 30, rx = 70 + r() * 90, ry = 10 + r() * 10;
    const speed = (0.09 + r() * 0.06) * (i % 2 ? 1 : -1), ph = r() * 6.28;
    const a = ph + t * speed, depth = Math.sin(a);
    const x = cx + rx * Math.cos(a), y = cy + ry * depth + 4 * Math.sin(t * 0.3 + ph);
    const span = (24 + r() * 8) * (1 + 0.18 * depth);
    const beating = Math.sin(t * 0.45 + ph * 2) > 0.6;
    const flap = beating ? Math.sin(t * 7.5 + ph) : 0.25 + 0.12 * Math.sin(t * 0.9 + ph);   // gliding: wings held a little up
    ctx.fillStyle = `rgba(112, 108, 120, ${0.7 + 0.12 * depth})`;   // a hazy grey-mauve, like the far towers
    bird(ctx, x, y, span, flap, Math.sign(-Math.sin(a) * speed) || 1);
  }
}

function nightBirds(ctx: Ctx, t: number, night: boolean) {
  ctx.lineCap = 'round';
  for (let i = 0; i < (night ? 3 : 8); i++) {
    const r = rnd(300 + i);
    const cx = 400 + r() * 420, cy = 440 + r() * 60, rx = 34 + r() * 60, ry = rx * (0.28 + r() * 0.12);   // over the skyline and the bridge, where the card shows the sky
    const speed = (0.16 + r() * 0.12) * (r() > 0.5 ? 1 : -1), ph = r() * 6.28;
    const a = ph + t * speed;
    const x = cx + rx * Math.cos(a), depth = Math.sin(a);
    const y = cy + ry * depth + 6 * Math.sin(t * 0.21 + ph);
    const s = 4.6 + 1.4 * depth + r();
    const wing = Math.sin(t * 0.7 + ph * 3) > 0.55 ? 3.1 * Math.sin(t * 11 + ph) : 1.2 + 0.4 * Math.sin(t * 1.3 + ph);
    const dir = Math.sign(-Math.sin(a) * speed) || 1;
    ctx.strokeStyle = night ? 'rgba(20, 24, 40, 0.55)' : `rgba(72, 72, 82, ${0.5 + 0.12 * depth})`;
    ctx.lineWidth = 1.15 + 0.3 * depth;
    ctx.beginPath();
    ctx.moveTo(x - s, y - wing - dir * 0.4); ctx.quadraticCurveTo(x - s * 0.45, y - wing * 0.15 - 0.6, x, y);
    ctx.quadraticCurveTo(x + s * 0.45, y - wing * 0.15 - 0.6, x + s, y - wing + dir * 0.4);
    ctx.stroke();
  }
}

function stars(ctx: Ctx, t: number) {
  for (const [x, y, r, ph, b] of data.dark.stars) {
    const a = b * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * (0.9 + (ph % 1.3)) + ph))) * 0.85;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
    g.addColorStop(0, `rgba(255, 246, 225, ${a})`); g.addColorStop(0.35, `rgba(255, 240, 210, ${a * 0.45})`); g.addColorStop(1, 'rgba(255, 240, 210, 0)');
    ctx.fillStyle = g; ctx.fillRect(x - r * 3.2, y - r * 3.2, r * 6.4, r * 6.4);
  }
}

// Cars along the bridge deck, hidden behind the tower: small shapes by day,
// headlights one way and tail lights the other by night.
const BRIDGE = [[0, 1, 0.055], [0.37, 1, 0.05], [0.7, -1, 0.06], [0.15, -1, 0.052], [0.55, 1, 0.058], [0.85, -1, 0.054], [0.25, 1, 0.062], [0.45, -1, 0.057], [0.92, 1, 0.051]];
const deckLen = DECK.slice(1).reduce((L, p, i) => L + Math.hypot(p[0] - DECK[i][0], p[1] - DECK[i][1]), 0);
function onDeck(u: number) {
  let s = u * deckLen;
  for (let i = 1; i < DECK.length; i++) {
    const d = Math.hypot(DECK[i][0] - DECK[i - 1][0], DECK[i][1] - DECK[i - 1][1]);
    if (s <= d || i === DECK.length - 1) { const k = Math.min(1, s / d); return [DECK[i - 1][0] + (DECK[i][0] - DECK[i - 1][0]) * k, DECK[i - 1][1] + (DECK[i][1] - DECK[i - 1][1]) * k]; }
    s -= d;
  }
  return DECK[DECK.length - 1];
}
function bridgeCars(ctx: Ctx, t: number, night: boolean, base: HTMLImageElement) {
  if (night) return nightBridgeCars(ctx, t, true);
  soft(ctx, 480, 110, (c) => dayBridgeCars(c, t), 0.95);
  inFront(ctx, base);
}
// The bridge's railing (its top edge, left of the tower and right of it); by
// day the traffic drives just behind it, roofs showing over the balusters.
const RAIL = [[467, 567], [517, 558], [617, 540], [645, 540], [700, 527], [760, 513], [790, 504], [833, 497]];
function railY(x: number) {
  for (let i = 1; i < RAIL.length; i++) if (x <= RAIL[i][0]) { const [x0, y0] = RAIL[i - 1], [x1, y1] = RAIL[i]; return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }
  return RAIL[RAIL.length - 1][1];
}
// What stands in front of the traffic, redrawn from the painting over it: the
// railing (balusters, so a little of the cars shows between them) and the
// tower's stone (the cars pass behind it, seen only through its arches).
function inFront(ctx: Ctx, base: HTMLImageElement) {
  ctx.save();
  ctx.beginPath();
  RAIL.forEach(([x, y], i) => (i ? ctx.lineTo(x, y + 1) : ctx.moveTo(x, y + 1)));
  for (let i = RAIL.length - 1; i >= 0; i--) ctx.lineTo(RAIL[i][0], RAIL[i][1] + 14);
  ctx.closePath();
  ctx.clip();
  ctx.globalAlpha = 0.72; ctx.drawImage(base, 0, 0, S, S);
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.rect(615, 470, 117, 95);
  ctx.rect(645, 470, 14, 63); ctx.rect(683, 470, 17, 63);   // the arches: the cars show through them
  ctx.clip('evenodd');
  ctx.drawImage(base, 0, 0, S, S);
  ctx.restore();
}
function dayBridgeCars(ctx: Ctx, t: number) {
  BRIDGE.forEach(([o, dir, v], i) => {
    let u = (o + t * v * 0.6) % 1; if (dir < 0) u = 1 - u;
    const x = 467 + u * (833 - 467), y = railY(x) + 7;   // the road, just behind the railing
    const ang = Math.atan2(railY(x + 4) - railY(x - 4), 8);
    const fade = smooth(u / 0.06) * smooth((1 - u) / 0.06);
    ctx.save(); ctx.globalAlpha = fade * 0.9;
    ctx.translate(x, y); ctx.rotate(ang);
    paintedCar(ctx, 0, 0, 30, dir, BRIDGE_FLEET[i % BRIDGE_FLEET.length], AIR_BRIDGE, 0.45);
    ctx.restore();
  });
}

function nightBridgeCars(ctx: Ctx, t: number, night: boolean) {
  for (const [o, dir, v] of BRIDGE) {
    let u = (o + t * v) % 1; if (dir < 0) u = 1 - u;
    const [x, y] = onDeck(u);
    if (x > TOWER[0] - 2 && x < TOWER[1] + 2) continue;
    const fade = smooth(u / 0.06) * smooth((1 - u) / 0.06);
    if (!night) {
      ctx.fillStyle = `rgba(95, 92, 98, ${0.55 * fade})`;
      ctx.beginPath(); ctx.roundRect(x - 4, y + 0.5, 8, 3.2, 1.2); ctx.fill();
      continue;
    }
    const col = dir > 0 ? [255, 236, 200] : [255, 70, 50];
    for (const dx of [-1.6, 1.6]) glow(ctx, x + dx, y + 3, 3.2, col, 0.85 * fade);
  }
}

// Traffic along the cross street at the end of the block (the waterfront road
// under the bridge): small cars side-on, both ways, between the planter on the
// left and the lamp posts on the right. Drawn small and scaled up, so they come
// out as soft as the painting around them.
const CROSS = { x0: 712, x1: 840, len: 36, h: 13, lanes: [[672.5, 0.92, -1], [677.5, 1, 1]] };
const COLORS = [[150, 40, 38], [60, 72, 96], [196, 190, 178], [44, 46, 52], [205, 170, 60], [92, 110, 100]];
const CX = CROSS.x0 - 24, CY = 640, CW = CROSS.x1 - CROSS.x0 + 48, CH = 60, CR = 0.5;
const crossLayer = layer(CW * CR, CH * CR);
function crossTraffic(ctx: Ctx, t: number, night: boolean) {
  const c = crossLayer.getContext('2d')!;
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, CW * CR, CH * CR);
  c.setTransform(CR, 0, 0, CR, -CX * CR, -CY * CR);
  CROSS.lanes.forEach(([yb, sc, dir], li) => {
    const r = rnd(900 + li), span = CW + 2 * CROSS.len * sc + 120;
    const laneSpeed = 22 + r() * 10;   // one speed per lane: they keep their gaps
    for (let k = 0; k < 3; k++) {
      const speed = night ? 22 + r() * 10 : laneSpeed, col = COLORS[Math.floor(r() * COLORS.length)];
      const u = (t * speed + r() * 60 + (k * span) / 3) % span;
      const cx = dir > 0 ? CX - CROSS.len * sc + u : CX + CW + CROSS.len * sc - u;
      if (night) sideCar(c, cx, yb, sc, dir, col, night);
      else paintedCar(c, cx, yb, CROSS.len * sc * 1.05, dir, CROSS_FLEET[(li * 3 + k) % CROSS_FLEET.length], AIR_CROSS, 0.38);
    }
  });
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'destination-in';
  const g = c.createLinearGradient(0, 0, CW * CR, 0), e = 22 / CW, f = 10 / CW;
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(e, 'rgba(0,0,0,0)'); g.addColorStop(e + f, 'rgba(0,0,0,1)');
  g.addColorStop(1 - e - f, 'rgba(0,0,0,1)'); g.addColorStop(1 - e, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, CW * CR, CH * CR);
  c.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = night ? 0.92 : 1; ctx.drawImage(crossLayer, CX, CY, CW, CH); ctx.globalAlpha = 1;
}
function sideCar(ctx: Ctx, cx: number, yb: number, sc: number, dir: number, col: number[], night: boolean, hazeK?: number) {
  const L = CROSS.len * sc, H = CROSS.h * sc, x = cx - L / 2, top = yb - H;
  const haze = night ? [20, 20, 28] : hazeK ? [214, 208, 214] : [226, 206, 200], k = hazeK ?? (night ? 0.78 : 0.55);
  const c = col.map((v, i) => Math.round(v * (1 - k) + haze[i] * k));
  const shade = c.map((v) => Math.round(v * 0.72));
  ctx.fillStyle = `rgb(${c})`;
  ctx.beginPath(); ctx.roundRect(x, top + H * 0.42, L, H * 0.42, H * 0.16); ctx.fill();
  const f = dir > 0 ? 1 : -1, cx0 = cx - f * L * 0.08;
  ctx.beginPath();
  ctx.moveTo(cx0 - f * L * 0.3, top + H * 0.44); ctx.lineTo(cx0 - f * L * 0.2, top + H * 0.06);
  ctx.lineTo(cx0 + f * L * 0.12, top + H * 0.06); ctx.lineTo(cx0 + f * L * 0.25, top + H * 0.44); ctx.closePath(); ctx.fill();
  ctx.fillStyle = night ? 'rgba(255, 200, 140, 0.18)' : `rgba(${shade}, 0.9)`;
  ctx.beginPath(); ctx.moveTo(cx0 - f * L * 0.24, top + H * 0.42); ctx.lineTo(cx0 - f * L * 0.17, top + H * 0.14);
  ctx.lineTo(cx0 + f * L * 0.1, top + H * 0.14); ctx.lineTo(cx0 + f * L * 0.2, top + H * 0.42); ctx.closePath(); ctx.fill();
  ctx.fillStyle = night ? 'rgb(12, 12, 16)' : `rgb(${shade.map((v) => v * 0.5)})`;
  for (const wx of [x + L * 0.2, x + L * 0.8]) { ctx.beginPath(); ctx.arc(wx, yb - H * 0.13, H * 0.15, 0, 7); ctx.fill(); }
  if (!night) return;
  const front = cx + (f * L) / 2, back = cx - (f * L) / 2, ly = top + H * 0.6;
  glow(ctx, front, ly, 8 * sc, [255, 236, 200], 1);
  glow(ctx, back, ly, 5 * sc, [255, 60, 40], 0.9);
  for (const [lx, col, a] of [[front, [255, 220, 170], 0.32], [back, [255, 70, 50], 0.28]] as const) {
    const g = ctx.createLinearGradient(0, yb, 0, yb + 14);
    g.addColorStop(0, `rgba(${col}, ${a})`); g.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = g; ctx.fillRect(lx - 1.5, yb, 3, 14);
  }
}

// By day, cars painted rather than drawn: a shaded body (sunlit top, shadowed
// sills), dark glass catching the sky, soft tyres and a shadow under it, then
// grain, a slight blur and the haze of the air between, sampled from the
// painting where it drives, so it sits in the picture like the parked cars do.
const SPRITE_W = 180, SPRITE_H = 66;
const sprites = new Map<string, HTMLCanvasElement>();
let grainTile: HTMLCanvasElement | null = null;
function grain() {
  if (grainTile) return grainTile;
  grainTile = layer(64, 64); const g = grainTile.getContext('2d')!, d = g.createImageData(64, 64), r = rnd(77);
  for (let i = 0; i < d.data.length; i += 4) { const v = 110 + r() * 40; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); return grainTile;
}
type Kind = 'sedan' | 'cab' | 'hatch' | 'suv' | 'pickup' | 'van' | 'bus';
// Each kind in profile, facing right, in a box W x H whose wheels sit on y = H - 3.
const KINDS: Record<Kind, { W: number; H: number; wheels: number[]; r: number; lamp: number }> = {
  sedan: { W: 180, H: 66, wheels: [44, 140], r: 11, lamp: 168 },
  cab: { W: 180, H: 66, wheels: [44, 140], r: 11, lamp: 168 },
  hatch: { W: 150, H: 66, wheels: [38, 116], r: 11, lamp: 136 },
  suv: { W: 186, H: 74, wheels: [46, 146], r: 13, lamp: 172 },
  pickup: { W: 192, H: 70, wheels: [42, 152], r: 12, lamp: 178 },
  van: { W: 212, H: 86, wheels: [42, 132, 178], r: 12, lamp: 198 },
  bus: { W: 330, H: 96, wheels: [62, 262], r: 13, lamp: 318 },   // (drawn at 0.8: a short city bus at this distance)
};
function shape(g: Ctx, kind: Kind) {
  g.beginPath();
  switch (kind) {
    case 'sedan': case 'cab':
      g.moveTo(10, 50); g.quadraticCurveTo(6, 40, 14, 34); g.lineTo(48, 30); g.quadraticCurveTo(62, 14, 82, 12); g.lineTo(118, 12);
      g.quadraticCurveTo(132, 14, 142, 29); g.lineTo(166, 33); g.quadraticCurveTo(176, 36, 174, 48); g.lineTo(170, 54); g.lineTo(14, 54); break;
    case 'hatch':
      g.moveTo(10, 50); g.quadraticCurveTo(6, 40, 12, 22); g.quadraticCurveTo(16, 12, 30, 12); g.lineTo(84, 12);
      g.quadraticCurveTo(98, 13, 110, 28); g.lineTo(134, 33); g.quadraticCurveTo(144, 37, 142, 48); g.lineTo(138, 54); g.lineTo(14, 54); break;
    case 'suv':
      g.moveTo(10, 60); g.lineTo(10, 20); g.quadraticCurveTo(11, 10, 24, 10); g.lineTo(130, 10);
      g.quadraticCurveTo(142, 11, 150, 30); g.lineTo(174, 34); g.quadraticCurveTo(182, 38, 181, 50); g.lineTo(178, 62); g.lineTo(14, 62); break;
    case 'pickup':
      g.moveTo(10, 58); g.lineTo(10, 34); g.lineTo(98, 34); g.lineTo(98, 18); g.quadraticCurveTo(100, 12, 112, 12); g.lineTo(130, 12);
      g.quadraticCurveTo(142, 14, 150, 30); g.lineTo(178, 34); g.quadraticCurveTo(187, 38, 186, 50); g.lineTo(182, 58); break;
    case 'van':
      g.moveTo(8, 74); g.lineTo(8, 10); g.quadraticCurveTo(8, 6, 14, 6); g.lineTo(150, 6); g.lineTo(150, 30); g.lineTo(176, 30);
      g.quadraticCurveTo(194, 32, 202, 52); g.lineTo(206, 72); g.lineTo(204, 76); g.lineTo(8, 76); break;
    case 'bus':
      g.moveTo(6, 84); g.lineTo(6, 16); g.quadraticCurveTo(6, 8, 16, 8); g.lineTo(312, 8); g.quadraticCurveTo(324, 8, 325, 22);
      g.lineTo(326, 82); g.lineTo(322, 86); g.lineTo(8, 86); break;
  }
  g.closePath();
}
function windows(g: Ctx, kind: Kind) {
  const quad = (pts: number[][]) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); g.closePath(); g.fill(); };
  switch (kind) {
    case 'sedan': case 'cab': quad([[56, 30], [74, 17], [98, 16], [98, 30]]); quad([[103, 16], [116, 16], [136, 30], [103, 30]]); break;
    case 'hatch': quad([[18, 28], [24, 17], [56, 16], [56, 28]]); quad([[61, 16], [82, 16], [104, 28], [61, 28]]); break;
    case 'suv': quad([[18, 30], [20, 16], [64, 15], [64, 30]]); quad([[69, 15], [104, 15], [104, 30], [69, 30]]); quad([[109, 15], [130, 15], [144, 30], [109, 30]]); break;
    case 'pickup': quad([[104, 18], [130, 17], [144, 32], [104, 32]]); break;
    case 'van': quad([[156, 34], [176, 34], [190, 50], [156, 50]]); break;
    case 'bus': for (let x = 22; x < 296; x += 34) quad([[x, 20], [x + 28, 20], [x + 28, 44], [x, 44]]); quad([[300, 20], [318, 20], [320, 52], [300, 52]]); break;
  }
}
function carSprite(kind: Kind, col: number[], dir: number, air: number[], k: number) {
  const key = `${kind}|${col}|${dir}|${air}|${k}`;
  let c = sprites.get(key); if (c) return c;
  const K = KINDS[kind], W = K.W, H = K.H;
  c = layer(W, H); const g = c.getContext('2d')!;
  g.translate(dir > 0 ? 0 : W, 0); g.scale(dir > 0 ? 1 : -1, 1);   // drawn facing right
  const mix = (f: number, add = 0, cc = col) => `rgb(${cc.map((v) => Math.max(0, Math.min(255, Math.round(v * f + add))))})`;
  // shadow on the road
  const sh = g.createRadialGradient(W / 2, H - 6, 4, W / 2, H - 6, W / 2); sh.addColorStop(0, 'rgba(60,40,30,0.35)'); sh.addColorStop(1, 'rgba(60,40,30,0)');
  g.save(); g.scale(1, 0.12); g.fillStyle = sh; g.fillRect(0, (H - 6) / 0.12 - W / 2, W, W); g.restore();
  // body: sunlit on top, shadowed at the sills (the smaller outlines sit on the box's floor)
  g.save(); g.translate(0, H - (kind === 'suv' ? 74 : kind === 'pickup' ? 70 : kind === 'van' ? 86 : kind === 'bus' ? 96 : 66));
  const body = g.createLinearGradient(0, 8, 0, H - 10); body.addColorStop(0, mix(1.12, 18)); body.addColorStop(0.45, mix(1)); body.addColorStop(1, mix(0.62));
  g.fillStyle = body; shape(g, kind); g.fill();
  if (kind === 'bus') { g.fillStyle = mix(1, 0, [44, 92, 170]); g.fillRect(6, 54, 320, 10); }   // a city bus: white with a blue band
  if (kind === 'van') { g.fillStyle = mix(0.85); g.fillRect(150, 30, 2, 44); }                 // where the box meets the cab
  if (kind === 'pickup') { g.fillStyle = mix(0.55); g.fillRect(14, 34, 82, 3); }               // the bed's rim
  const glass = g.createLinearGradient(0, 15, 0, 48); glass.addColorStop(0, 'rgba(225,222,228,0.95)'); glass.addColorStop(1, 'rgba(70,74,90,0.95)');
  g.fillStyle = glass; windows(g, kind);
  if (kind === 'cab') { g.fillStyle = 'rgb(245, 238, 220)'; g.fillRect(88, 5, 24, 7); g.fillStyle = 'rgb(200, 150, 60)'; g.fillRect(88, 11, 24, 1.5); }   // the roof light
  // a highlight along the shoulder, the sun from the left like the painting's
  g.strokeStyle = mix(1.2, 40); g.globalAlpha = 0.45; g.lineWidth = 2; g.beginPath();
  const sy = kind === 'bus' ? 50 : kind === 'van' ? 52 : 35; g.moveTo(14, sy); g.lineTo(W - 14, sy); g.stroke(); g.globalAlpha = 1;
  g.restore();
  // tyres and lamps
  for (const x of K.wheels) { const y = H - 3 - K.r; const w = g.createRadialGradient(x, y, 1, x, y, K.r); w.addColorStop(0, '#5a5658'); w.addColorStop(0.55, '#2a2829'); w.addColorStop(1, 'rgba(30,28,29,0.6)'); g.fillStyle = w; g.beginPath(); g.arc(x, y, K.r, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(255,240,205,0.9)'; g.fillRect(K.lamp, H - 28, 5, 4);
  g.fillStyle = 'rgba(190,50,40,0.85)'; g.fillRect(9, H - 28, 4, 4);
  // grain, then the air between us and it (only on the vehicle)
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.14; g.fillStyle = g.createPattern(grain(), 'repeat')!; g.fillRect(0, 0, W, H);
  g.globalAlpha = k; g.fillStyle = `rgb(${air})`; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  sprites.set(key, c); return c;
}
// len: the length a sedan would have there (others are longer or shorter in proportion).
function paintedCar(ctx: Ctx, cx: number, yb: number, len: number, dir: number, v: Vehicle, air: number[], k: number) {
  const K = KINDS[v[0]], s = (len / 164) * (v[0] === 'bus' ? 0.8 : 1), w = K.W * s, h = K.H * s;
  ctx.save(); ctx.filter = `blur(${Math.max(0.3, len / 60).toFixed(2)}px)`;
  ctx.drawImage(carSprite(v[0], v[1], dir, air, k), cx - w / 2, yb - (K.H - 10) * s, w, h);
  ctx.restore();
}
type Vehicle = [Kind, number[]];
const BLUE = [60, 84, 140], WHITE = [232, 230, 224], RED = [168, 48, 42], CAB = [222, 176, 52], GREY = [112, 120, 128], BLACK = [36, 40, 46], GREEN = [70, 104, 84], SILVER = [180, 182, 184], BUS = [236, 236, 232];
const CROSS_FLEET: Vehicle[] = [['cab', CAB], ['bus', BUS], ['sedan', BLUE], ['pickup', RED], ['hatch', SILVER], ['van', WHITE]];
const BRIDGE_FLEET: Vehicle[] = [['sedan', GREY], ['cab', CAB], ['suv', BLACK], ['van', WHITE], ['hatch', RED], ['sedan', BLUE], ['bus', BUS], ['pickup', GREEN], ['cab', CAB]];
const AIR_CROSS = [237, 206, 178], AIR_BRIDGE = [208, 185, 179];

// By night, the wet road's reflections shimmer: thin bands shifted side to side.
function ripple(ctx: Ctx, base: HTMLImageElement, [x0, y0, x1, y1]: number[], t: number) {
  for (let y = y0; y < y1; y += 2) {
    const k = smooth((y - y0) / 40);
    const dx = k * (0.9 * Math.sin(y * 0.21 - t * 1.7) + 0.5 * Math.sin(y * 0.53 + t * 2.3));
    ctx.drawImage(base, x0, y, x1 - x0, 2, x0 + dx, y, x1 - x0, 2);
  }
}

function draw(ctx: Ctx, m: Mode, haze: HTMLImageElement, night: boolean, t: number) {
  ctx.drawImage(m.base, 0, 0, S, S);
  if (night) for (const r of data.dark.road) ripple(ctx, m.base, r, t);
  crossTraffic(ctx, t, night);
  bridgeCars(ctx, t, night, m.base);
  if (!night) {
    clouds(ctx, haze, m.sky, t, false);
    mist(ctx, haze, t);
  } else {
    stars(ctx, t);
    clouds(ctx, haze, m.sky, t, true);
    data.dark.city.forEach((b, i) => { if (i % 3 === 0) patch(ctx, m.off, b, offAmount(t, 100 + i, 10 + (i % 7) * 2, 4, 0.3)); });
    data.dark.windows.forEach((b, i) => { if (i % 3 === 0) patch(ctx, m.off, b, offAmount(t, 500 + i, 12 + (i % 5) * 2, 5, 0.2)); });
  }
  birds(ctx, t, night);
  patch(ctx, m.off, (night ? data.dark : data.light).hand as Rect, handOff(t));
}

const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = src; });

// Runs the canvas while `active()` says the card is open; shows it once its
// first frame is drawn (the still painting is under it until then, and if
// anything fails).
export function mountAboutScene(canvas: HTMLCanvasElement, opts: { active: () => boolean; night: () => boolean; onChange: (f: () => void) => void }) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const base = import.meta.env.BASE_URL + 'images/';
  let assets: Promise<{ day: Mode; night: Mode; haze: HTMLImageElement }> | null = null;
  const loadAll = () => assets ??= Promise.all([
    load(base + 'about-nyc-light.webp'), load(base + 'about-nyc-light-off.webp'), load(base + 'about-sky-light.webp'),
    load(base + 'about-nyc-dark.webp'), load(base + 'about-nyc-dark-off.webp'), load(base + 'about-sky-dark.webp'),
    load(base + 'about-haze.webp'),
  ]).then(([b1, o1, s1, b2, o2, s2, haze]) => ({ day: { base: b1, off: o1, sky: s1 }, night: { base: b2, off: o2, sky: s2 }, haze }));
  let raf = 0, last = 0;
  const t0 = performance.now() / 1000 - 40;   // start mid-way through everyone's rhythms
  const frame = (a: Awaited<NonNullable<typeof assets>>) => (now: number) => {
    raf = 0;
    if (!opts.active() || document.hidden) return;
    raf = requestAnimationFrame(frame(a));
    if (now - last < 1000 / FPS - 2) return;
    last = now;
    const night = opts.night();
    draw(ctx, night ? a.night : a.day, a.haze, night, now / 1000 - t0);
    canvas.hidden = false;
  };
  const start = () => {
    if (raf || !opts.active() || document.hidden) return;
    loadAll().then((a) => { if (!raf) raf = requestAnimationFrame(frame(a)); }).catch(() => { canvas.hidden = true; });
  };
  opts.onChange(start);
  document.addEventListener('visibilitychange', start);
  start();
}
