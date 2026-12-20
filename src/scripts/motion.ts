// Whether the strip is moving. The heavy start-up work after the page loads
// (each 3D phone's WebGL context, model and reflections; each cover's
// background shader) runs only once the strip has been still a moment:
// started mid-scroll, it took the main thread, and the strip (moved from JS,
// frame by frame) stuttered when scrolled right after loading. Until then each
// cover shows its pre-rendered picture or CSS gradient, which look the same.
const QUIET_MS = 300;
let movingUntil = 0, timer = 0, held = false;
const waiting: (() => void)[] = [];

function flush() {
  timer = 0;
  if (held) return;   // picked up again on release (hold)
  const wait = movingUntil - performance.now();
  if (wait > 0) { timer = window.setTimeout(flush, wait); return; }
  // One at a time: each may take a while, and the strip may start moving again.
  const f = waiting.shift();
  if (f) f();
  if (waiting.length && !timer) timer = window.setTimeout(flush, 0);
}

// Called by the strip every frame it moves.
export function markMoving() { movingUntil = performance.now() + QUIET_MS; }

// Runs f once the strip has been still QUIET_MS (straight away if it is).
export function whenQuiet(f: () => void) {
  waiting.push(f);
  if (!timer) timer = window.setTimeout(flush, Math.max(0, movingUntil - performance.now()));
}

// Holds all of it while the About card is opening or open (about-card.ts):
// started then, a cover's shader or a 3D phone landed mid-animation and the
// card stuttered as it grew, worst on a click soon after the page loaded.
export function hold(on: boolean) {
  held = on;
  if (!on && waiting.length && !timer) timer = window.setTimeout(flush, 0);
}
