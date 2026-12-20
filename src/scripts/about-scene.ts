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
  // Steady most of the time, then a spell of flashing as the light is about to
  // change: on about 1 s, off about 0.7 s, easing as an incandescent lamp does.
  const c = t % 40;
  if (c < 26) return 0;
  const f = (c - 26) % 1.7;
  return f > 1 ? smooth((f - 1) / 0.12) * smooth((1.7 - f) / 0.12) : 0;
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
const softLayer = layer(S * 2, 300);
function soft(ctx: Ctx, y0: number, h: number, paint: (c: Ctx) => void, alpha: number, res = 0.5) {
  const c = softLayer.getContext('2d')!;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, S * 2, 300);
  c.setTransform(res, 0, 0, res, 0, -y0 * res);
  paint(c);
  c.setTransform(1, 0, 0, 1, 0, 0);
  ctx.save(); ctx.globalAlpha = alpha; ctx.filter = res < 1 ? 'blur(0.6px)' : 'none';
  ctx.drawImage(softLayer, 0, 0, S * res, h * res, 0, y0, S, h);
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
  if (night) return nightBridgeCars(ctx, t);
  soft(ctx, 480, 110, (c) => dayBridgeCars(c, t), 0.95, 2);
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
  const L = 833 - 467;
  [1, -1].forEach((dir, li) => {
    for (const [d, car] of along(BRIDGE_LANES[li], t, L, 9)) {
      const u = dir > 0 ? d / L : 1 - d / L;
      const x = 467 + u * L, y = railY(x) + 7;   // the road, just behind the railing
      const ang = Math.atan2(railY(x + 4) - railY(x - 4), 8);
      ctx.save(); ctx.globalAlpha = smooth(d / 20) * smooth((L - d) / 20) * 0.9;
      ctx.translate(x, y); ctx.rotate(ang);
      paintedCar(ctx, 0, 0, 30, dir, BRIDGE_FLEET[Math.floor(car.pick * BRIDGE_FLEET.length)], AIR_BRIDGE, 0.45);
      ctx.restore();
    }
  });
}

function nightBridgeCars(ctx: Ctx, t: number) {
  // Cars' lights along the deck, hidden behind the tower: headlights one way, tail lights the other.
  [1, -1].forEach((dir, li) => {
    for (const [d] of along(BRIDGE_LANES[li], t, deckLen, 8)) {
      const u = dir > 0 ? d / deckLen : 1 - d / deckLen;
      const [x, y] = onDeck(u);
      if (x > TOWER[0] - 2 && x < TOWER[1] + 2) continue;
      const fade = smooth(d / 20) * smooth((deckLen - d) / 20);
      const col = dir > 0 ? [255, 236, 200] : [255, 70, 50];
      for (const dx of [-1.6, 1.6]) glow(ctx, x + dx, y + 3, 3.2, col, 0.85 * fade);
    }
  });
}

// Traffic that never runs on a loop you could spot: each lane has its own list
// of vehicles for the next 20 minutes, arriving at irregular gaps (now and then
// a few close together), each with its own speed and a gentle surge and ease,
// and a faster one closes up and follows a slower one rather than passing it.
const HORIZON = 1200;
interface Car { start: number; v: number; ph: number; pick: number }
function lane(seed: number, gapMin: number, gapMax: number, vMin: number, vMax: number): Car[] {
  const r = rnd(seed), cars: Car[] = [];
  let at = r() * gapMax;
  while (at < HORIZON) {
    cars.push({ start: at, v: vMin + r() * (vMax - vMin), ph: r() * 6.28, pick: r() });
    at += r() < 0.25 ? 1.2 + r() * 1.6 : gapMin + r() * (gapMax - gapMin);   // sometimes a little bunch
  }
  return cars;
}
// Where each vehicle is along a lane of `length` (0 = where it enters), keeping `gap` behind the one ahead.
function along(cars: Car[], t: number, length: number, gap: number) {
  const tt = t % HORIZON, out: [number, Car][] = [];
  let ahead = Infinity;
  for (const c of cars) {
    if (c.start > tt) break;
    const dt = tt - c.start;
    let x = c.v * dt + 2.5 * Math.sin(dt * 0.35 + c.ph) - 2.5 * Math.sin(c.ph);
    x = Math.min(x, ahead - gap);
    ahead = x;
    if (x > length + gap) continue;
    if (x > -gap) out.push([x, c]);
  }
  return out;
}
const CROSS_LANES = [lane(910, 4, 15, 10, 19), lane(920, 5, 17, 9, 17)];
const BRIDGE_LANES = [lane(930, 4, 14, 4, 7.5), lane(940, 5, 16, 3.5, 7)];

// Traffic along the cross street at the end of the block (the waterfront road
// under the bridge): small cars side-on, both ways, between the planter on the
// left and the lamp posts on the right. Drawn small and scaled up, so they come
// out as soft as the painting around them.
const CROSS = { x0: 712, x1: 840, len: 36, h: 13, lanes: [[672.5, 0.92, -1], [677.5, 1, 1]] };
const COLORS = [[150, 40, 38], [60, 72, 96], [196, 190, 178], [44, 46, 52], [205, 170, 60], [92, 110, 100]];
const CX = CROSS.x0 - 24, CY = 640, CW = CROSS.x1 - CROSS.x0 + 48, CH = 60;
const crossLayer = layer(CW * 2, CH * 2);
function crossTraffic(ctx: Ctx, t: number, night: boolean) {
  const CR = night ? 0.5 : 2;   // by day at 2x: the painted cars keep their detail
  const c = crossLayer.getContext('2d')!;
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, CW * CR, CH * CR);
  c.setTransform(CR, 0, 0, CR, -CX * CR, -CY * CR);
  CROSS.lanes.forEach(([yb, sc, dir], li) => {
    const span = CW + 2 * CROSS.len * sc + 20;
    for (const [u, car] of along(CROSS_LANES[li], t, span, CROSS.len * sc * 1.25)) {
      const cx = dir > 0 ? CX - CROSS.len * sc + u : CX + CW + CROSS.len * sc - u;
      if (night) sideCar(c, cx, yb, sc, dir, COLORS[Math.floor(car.pick * COLORS.length)], night);
      else paintedCar(c, cx, yb, CROSS.len * sc * 1.05, dir, CROSS_FLEET[Math.floor(car.pick * CROSS_FLEET.length)], AIR_CROSS, 0.44);
    }
  });
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'destination-in';
  const g = c.createLinearGradient(0, 0, CW * CR, 0), e = 22 / CW, f = 10 / CW;
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(e, 'rgba(0,0,0,0)'); g.addColorStop(e + f, 'rgba(0,0,0,1)');
  g.addColorStop(1 - e - f, 'rgba(0,0,0,1)'); g.addColorStop(1 - e, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, CW * CR, CH * CR);
  c.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = night ? 0.92 : 1; ctx.drawImage(crossLayer, 0, 0, CW * CR, CH * CR, CX, CY, CW, CH); ctx.globalAlpha = 1;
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
// By day the traffic is painted to match the parked cars in the picture: boxy
// 90s sedans and wagons, a cab, a pickup, a box van, a city bus. Warm cream
// light on top and lavender-grey shade below, blue-grey glass, chrome strips
// and bumpers, cream headlights with orange corner lamps, light multi-spoke
// hubcaps, a soft darker outline, and the painting's own speckle over it all.
type Kind = 'sedan' | 'cab' | 'wagon' | 'suv' | 'pickup' | 'van' | 'bus';
// In profile, facing right, in a W x H box; wheels sit on y = H - 3.
const KINDS: Record<Kind, { W: number; H: number; wheels: number[]; r: number }> = {
  sedan: { W: 184, H: 64, wheels: [42, 142], r: 11 },
  cab: { W: 184, H: 64, wheels: [42, 142], r: 11 },
  wagon: { W: 184, H: 64, wheels: [42, 142], r: 11 },
  suv: { W: 176, H: 74, wheels: [40, 136], r: 13 },
  pickup: { W: 194, H: 70, wheels: [42, 156], r: 12 },
  van: { W: 214, H: 88, wheels: [44, 140, 182], r: 12 },
  bus: { W: 330, H: 96, wheels: [64, 262], r: 13 },
};
// Each kind's outline: body (lower box), greenhouse (cabin), glass panes, door seams.
interface Plan { body: number[][]; cabin: number[][]; glass: number[][][]; seams: number[]; handles: number[]; mirror?: number[]; belt: number; lamps: number[]; }
function plan(kind: Kind, H: number): Plan {
  const f = H - 3;   // the ground
  switch (kind) {
    case 'sedan': case 'cab': return {
      body: [[6, f - 10], [6, f - 28], [10, f - 31], [48, f - 32], [134, f - 32], [172, f - 30], [178, f - 26], [178, f - 10]],
      cabin: [[46, f - 32], [62, f - 50], [112, f - 50], [134, f - 32]],
      glass: [[[52, f - 33], [64, f - 47], [86, f - 47], [86, f - 33]], [[90, f - 33], [90, f - 47], [110, f - 47], [127, f - 33]]],
      seams: [50, 88, 128], handles: [80, 120], mirror: [128, f - 36], belt: f - 22, lamps: [f - 28, f - 22] };
    case 'wagon': return {
      body: [[6, f - 10], [6, f - 30], [10, f - 32], [134, f - 32], [172, f - 30], [178, f - 26], [178, f - 10]],
      cabin: [[8, f - 32], [12, f - 50], [112, f - 50], [134, f - 32]],
      glass: [[[14, f - 33], [17, f - 47], [48, f - 47], [48, f - 33]], [[52, f - 33], [52, f - 47], [86, f - 47], [86, f - 33]], [[90, f - 33], [90, f - 47], [110, f - 47], [127, f - 33]]],
      seams: [50, 88, 128], handles: [80, 120], mirror: [128, f - 36], belt: f - 22, lamps: [f - 28, f - 22] };
    case 'suv': return {
      body: [[6, f - 12], [6, f - 38], [10, f - 40], [124, f - 40], [166, f - 37], [172, f - 32], [172, f - 12]],
      cabin: [[8, f - 40], [10, f - 62], [104, f - 62], [124, f - 40]],
      glass: [[[13, f - 42], [15, f - 58], [42, f - 58], [42, f - 42]], [[46, f - 42], [46, f - 58], [76, f - 58], [76, f - 42]], [[80, f - 42], [80, f - 58], [102, f - 58], [118, f - 42]]],
      seams: [44, 78, 120], handles: [70, 112], mirror: [120, f - 44], belt: f - 26, lamps: [f - 36, f - 28] };
    case 'pickup': return {
      body: [[6, f - 10], [6, f - 34], [96, f - 34], [96, f - 32], [146, f - 32], [184, f - 30], [190, f - 26], [190, f - 10]],
      cabin: [[96, f - 32], [98, f - 52], [128, f - 52], [146, f - 32]],
      glass: [[[102, f - 34], [103, f - 48], [126, f - 48], [139, f - 34]]],
      seams: [96, 142], handles: [132], mirror: [142, f - 36], belt: f - 22, lamps: [f - 28, f - 22] };
    case 'van': return {
      body: [[150, f - 8], [150, f - 46], [170, f - 46], [196, f - 40], [210, f - 30], [210, f - 8]],
      cabin: [[6, f - 8], [6, f - 82], [152, f - 82], [152, f - 8]],   // the box
      glass: [[[156, f - 44], [168, f - 44], [190, f - 36], [156, f - 36]]],
      seams: [150, 194], handles: [186], mirror: [194, f - 42], belt: f - 20, lamps: [f - 26, f - 20] };
    case 'bus': return {
      body: [[4, f - 8], [4, f - 84], [10, f - 88], [318, f - 88], [326, f - 82], [326, f - 8]],
      cabin: [],
      glass: [...Array(8)].map((_, i) => [[18 + i * 34, f - 76], [46 + i * 34, f - 76], [46 + i * 34, f - 52], [18 + i * 34, f - 52]]).concat([[[296, f - 80], [320, f - 80], [322, f - 46], [296, f - 46]]]),
      seams: [150, 178, 292], handles: [], belt: f - 30, lamps: [f - 26, f - 20] };
  }
}
const poly = (g: Ctx, pts: number[][]) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); g.closePath(); };
let paintTex: HTMLImageElement | null = null;   // the painting's own speckle (about-texture.webp)
const SPRITE_RES = 3;   // drawn at 3x, so it scales down cleanly
function carSprite(kind: Kind, col: number[], dir: number, air: number[], k: number) {
  const key = `${kind}|${col}|${dir}|${air}|${k}`;
  let c = sprites.get(key); if (c) return c;
  const K = KINDS[kind], W = K.W, H = K.H, f = H - 3, P = plan(kind, H);
  c = layer(W * SPRITE_RES, H * SPRITE_RES); const g = c.getContext('2d')!;
  g.scale(SPRITE_RES, SPRITE_RES);
  g.translate(dir > 0 ? 0 : W, 0); g.scale(dir > 0 ? 1 : -1, 1);   // drawn facing right
  const tone = (v: number[], f2: number, toward?: number[], t = 0) => `rgb(${v.map((x, i) => Math.round(Math.max(0, Math.min(255, x * f2 * (1 - t) + (toward ? toward[i] * t : 0)))))})`;
  const CREAM = [255, 240, 214], SHADE = [118, 108, 130], DARK = [40, 36, 44];
  // a soft shadow on the road
  g.save(); g.translate(W / 2, f - 1); g.scale(1, 0.1);
  const sh = g.createRadialGradient(0, 0, 4, 0, 0, W * 0.55); sh.addColorStop(0, 'rgba(70,52,46,0.4)'); sh.addColorStop(1, 'rgba(70,52,46,0)');
  g.fillStyle = sh; g.fillRect(-W, -W, 2 * W, 2 * W); g.restore();
  // wheel arches (dark, behind the body's edge)
  g.fillStyle = tone(DARK, 1);
  for (const x of K.wheels) { g.beginPath(); g.arc(x, f - K.r, K.r + 2.5, Math.PI, 0); g.fill(); }
  const shaded = (y0: number, y1: number) => {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, tone(col, 1, CREAM, 0.42)); gr.addColorStop(0.35, tone(col, 1)); gr.addColorStop(0.8, tone(col, 0.92, SHADE, 0.22)); gr.addColorStop(1, tone(col, 0.7, SHADE, 0.45));
    return gr;
  };
  // the cabin (or the van's box), then the lower body over it
  if (P.cabin.length) { poly(g, P.cabin); g.fillStyle = shaded(f - 88, f - 30); g.fill(); }
  poly(g, P.body); g.fillStyle = shaded(f - 50, f - 8); g.fill();
  // wheel arch cut-outs on the body
  g.fillStyle = tone(DARK, 1);
  for (const x of K.wheels) { g.beginPath(); g.arc(x, f - K.r + 1, K.r + 2, Math.PI, 0); g.fill(); }
  // glass: blue-grey, the sky's reflection high, darker low, a soft streak across
  const glass = g.createLinearGradient(0, f - 80, 0, f - 33);
  glass.addColorStop(0, 'rgb(176, 186, 204)'); glass.addColorStop(1, 'rgb(76, 86, 108)');
  g.fillStyle = glass;
  for (const p of P.glass) { poly(g, p); g.fill(); }
  g.save(); g.beginPath(); for (const p of P.glass) { g.moveTo(p[0][0], p[0][1]); for (const q of p.slice(1)) g.lineTo(q[0], q[1]); g.closePath(); } g.clip();
  g.strokeStyle = 'rgba(240, 236, 232, 0.35)'; g.lineWidth = 5;
  for (let x = -40; x < W; x += 46) { g.beginPath(); g.moveTo(x, f); g.lineTo(x + 34, f - 90); g.stroke(); }
  g.restore();
  // details: belt chrome, door seams and handles, mirror, bumpers, lamps
  g.strokeStyle = 'rgba(236, 232, 226, 0.75)'; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(10, P.belt); g.lineTo(W - 10, P.belt); g.stroke();
  g.strokeStyle = tone(col, 0.55, SHADE, 0.3); g.lineWidth = 1;
  for (const x of P.seams) { g.beginPath(); g.moveTo(x, P.belt - 12); g.lineTo(x, f - 10); g.stroke(); }
  g.fillStyle = tone(DARK, 1.4);
  for (const x of P.handles) g.fillRect(x, P.belt - 7, 6, 2);
  if (P.mirror) { g.fillStyle = tone(col, 0.8); g.beginPath(); g.ellipse(P.mirror[0], P.mirror[1], 4, 3, 0, 0, 7); g.fill(); }
  const front = Math.max(...P.body.map((p) => p[0])), back = Math.min(...P.body.map((p) => p[0]));
  g.fillStyle = 'rgb(196, 194, 196)';   // chrome bumpers
  g.fillRect(front - 6, f - 16, 8, 7); g.fillRect(back - 2, f - 16, 8, 7);
  const [ly0, ly1] = P.lamps;
  g.fillStyle = 'rgb(252, 238, 206)'; g.fillRect(front - 5, ly0, 6, ly1 - ly0);                 // headlight
  g.fillStyle = 'rgb(236, 140, 50)'; g.fillRect(front - 10, ly0, 4, ly1 - ly0);                 // the orange corner lamp
  g.fillStyle = 'rgb(186, 52, 44)'; g.fillRect(back, ly0, 5, ly1 - ly0);                       // tail light
  if (kind === 'cab') {   // the roof light and the cab's dark trim
    g.fillStyle = 'rgb(246, 240, 226)'; g.fillRect(78, f - 57, 26, 7); g.fillStyle = 'rgb(214, 160, 60)'; g.fillRect(78, f - 51, 26, 1.6);
    g.fillStyle = 'rgba(60, 50, 40, 0.5)'; g.fillRect(10, f - 15, 166, 2);
  }
  if (kind === 'bus') {   // a city bus: a blue band, a destination sign, its doors
    g.fillStyle = 'rgb(58, 98, 170)'; g.fillRect(4, f - 46, 322, 10);
    g.fillStyle = 'rgb(34, 30, 30)'; g.fillRect(296, f - 86, 24, 6); g.fillStyle = 'rgb(240, 168, 60)'; g.fillRect(299, f - 84, 16, 2);
    g.fillStyle = 'rgba(70, 80, 100, 0.85)'; g.fillRect(152, f - 46, 24, 36); g.fillRect(294, f - 44, 28, 34);
  }
  if (kind === 'van') { g.fillStyle = tone(col, 0.86); g.fillRect(6, f - 40, 146, 6); }   // a stripe along the box
  if (kind === 'pickup') { g.fillStyle = tone(col, 0.6, SHADE, 0.3); g.fillRect(8, f - 34, 88, 2.5); }   // the bed's rim
  // tyres and light multi-spoke hubcaps
  for (const x of K.wheels) {
    const y = f - K.r;
    g.fillStyle = 'rgb(38, 34, 38)'; g.beginPath(); g.arc(x, y, K.r, 0, 7); g.fill();
    g.fillStyle = 'rgb(196, 194, 198)'; g.beginPath(); g.arc(x, y, K.r * 0.55, 0, 7); g.fill();
    g.strokeStyle = 'rgba(110, 106, 112, 0.8)'; g.lineWidth = 0.8;
    for (let a = 0; a < 6; a++) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * K.r * 0.5, y + Math.sin(a) * K.r * 0.5); g.stroke(); }
  }
  // a soft, darker outline, as the painting draws its cars
  g.strokeStyle = tone(col, 0.5, DARK, 0.35); g.lineWidth = 1.6; g.lineJoin = 'round';
  if (P.cabin.length) { poly(g, P.cabin); g.stroke(); }
  poly(g, P.body); g.stroke();
  // the painting's speckle, then the air between us and it (only on the vehicle)
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  if (paintTex) {
    const shape = layer(c.width, c.height); shape.getContext('2d')!.drawImage(c, 0, 0);   // the vehicle's outline, to keep the speckle on it
    g.globalAlpha = 0.55; g.globalCompositeOperation = 'overlay';
    const pat = g.createPattern(paintTex, 'repeat')!; pat.setTransform(new DOMMatrix().scale(SPRITE_RES / 2)); g.fillStyle = pat; g.fillRect(0, 0, c.width, c.height);
    g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.drawImage(shape, 0, 0);
  }
  g.globalCompositeOperation = 'source-atop'; g.globalAlpha = k; g.fillStyle = `rgb(${air})`; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  sprites.set(key, c); return c;
}
// len: the length a sedan would have there (others longer or shorter in proportion).
function paintedCar(ctx: Ctx, cx: number, yb: number, len: number, dir: number, v: Vehicle, air: number[], k: number) {
  const K = KINDS[v[0]], s = (len / 172) * (v[0] === 'bus' ? 0.8 : 1), w = K.W * s, h = K.H * s;
  ctx.save(); ctx.filter = `blur(${Math.max(0.3, len / 30).toFixed(2)}px)`;   // (in the 2x layers: about half that on screen, as soft as the painting there)
  ctx.drawImage(carSprite(v[0], v[1], dir, air, k), cx - w / 2, yb - (K.H - 10) * s, w, h);
  ctx.restore();
}
type Vehicle = [Kind, number[]];
// The painting's palette: its parked cars' beige and silver, the cab, dusty blues and reds.
const BEIGE = [214, 198, 172], SILVER = [190, 188, 186], CAB = [232, 182, 62], DUSTBLUE = [96, 116, 150], MAROON = [140, 62, 58], SLATE = [72, 78, 90], CREAMW = [236, 228, 212], SAGE = [126, 140, 116], BUS = [238, 236, 230];
const CROSS_FLEET: Vehicle[] = [['cab', CAB], ['bus', BUS], ['sedan', DUSTBLUE], ['pickup', MAROON], ['wagon', BEIGE], ['van', CREAMW]];
const BRIDGE_FLEET: Vehicle[] = [['sedan', SILVER], ['cab', CAB], ['suv', SLATE], ['van', CREAMW], ['wagon', MAROON], ['sedan', DUSTBLUE], ['bus', BUS], ['pickup', SAGE], ['cab', CAB]];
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
  // Paced as things move seen from this far off: the mist and clouds barely
  // drifting, the gulls wheeling slowly (traffic keeps its own speeds).
  crossTraffic(ctx, t, night);
  bridgeCars(ctx, t, night, m.base);
  if (!night) {
    clouds(ctx, haze, m.sky, t * 0.3, false);
    mist(ctx, haze, t * 0.25);
  } else {
    stars(ctx, t);
    clouds(ctx, haze, m.sky, t * 0.3, true);
    data.dark.city.forEach((b, i) => { if (i % 3 === 0) patch(ctx, m.off, b, offAmount(t, 100 + i, 10 + (i % 7) * 2, 4, 0.3)); });
    data.dark.windows.forEach((b, i) => { if (i % 3 === 0) patch(ctx, m.off, b, offAmount(t, 500 + i, 12 + (i % 5) * 2, 5, 0.2)); });
  }
  birds(ctx, t * 0.7, night);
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
    load(base + 'about-haze.webp'), load(base + 'about-texture.webp'),
  ]).then(([b1, o1, s1, b2, o2, s2, haze, tex]) => (paintTex = tex, { day: { base: b1, off: o1, sky: s1 }, night: { base: b2, off: o2, sky: s2 }, haze }));
  let raf = 0, last = 0;
  const t0 = performance.now() / 1000 - 40;   // start mid-way through everyone's rhythms
  const frame = (a: Awaited<NonNullable<typeof assets>>) => (now: number) => {
    raf = 0;
    if (!opts.active() || document.hidden) return;
    raf = requestAnimationFrame(frame(a));
    if (now - last < 1000 / FPS - 2) return;
    last = now;
    const night = opts.night();
    const tNow = performance.now() / 1000 - t0;
    draw(ctx, night ? a.night : a.day, a.haze, night, tNow);   // (the clock, not the frame timestamp)
    canvas.hidden = false;
  };
  const start = () => {
    if (raf || !opts.active() || document.hidden) return;
    loadAll().then((a) => { if (!raf) raf = requestAnimationFrame(frame(a)); }).catch(() => { canvas.hidden = true; });
  };
  opts.onChange(start);
  document.addEventListener('visibilitychange', start);
  start();
  // Before the card is first opened, in idle time: fetch and decode the
  // pictures and draw a frame of each mode off screen, so the sprites, layers
  // and textures (the cars, clouds, mist) are made then rather than in the
  // card's first frames, where they made the opening stutter.
  return {
    // `ok` says whether now is a good moment (not while the card grows).
    prewarm: (ok: () => boolean = () => true) => loadAll().then(async (a) => {
      await Promise.all([a.day.base, a.day.off, a.day.sky, a.night.base, a.night.off, a.night.sky, a.haze].map((i) => i.decode().catch(() => {})));
      const off = layer(S, S).getContext('2d')!;
      const t = performance.now() / 1000 - t0;
      await new Promise<void>((r) => idle(() => { if (ok()) draw(off, a.day, a.haze, false, t); r(); }));
      await new Promise<void>((r) => idle(() => { if (ok()) draw(off, a.night, a.haze, true, t); r(); }));
    }).catch(() => {}),
  };
}
const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(() => f(), { timeout: 1000 }) : setTimeout(f, 50));
