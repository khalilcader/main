// A cover's phone in 3D (cover.video.device: iphone-3d): the iPhone 18 Pro model
// (iphone-18-pro.ts) under a fixed studio light, the cover's own recording on
// its screen. Its <video> stays in the page, hidden, so work-strip.ts and the
// player still play, pause, seek and swap it as for any cover; this draws it.
// The cover's shader backdrop shows through the transparent canvas.
//
// The shot comes from the cover's camera keys, as with the flat frame
// ([seconds, x, y, zoom], y down the phone, 0..1): always straight on, the phone
// moved and zoomed so that point sits in the middle, eased between keys and
// smoothed by a follow, with a slight breath while it holds.
import * as THREE from 'three';
import { buildIPhone18Pro } from './iphone-18-pro';
import { whenQuiet } from './motion';

type Key = number[];
const L = 150.01;                    // the phone's length (mm)
const FOV = 18;
const FILL = 0.86;                   // at zoom 1 the phone fills this share of the cover's height, like the flat frame (--device-height)
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Keys may carry a turn: [seconds, x, y, zoom, yaw, pitch] (degrees; yaw turns
// the phone's right edge away, pitch tips its top away). Missing ones are 0.
type Pose = { x: number; y: number; z: number; yaw: number; pitch: number };
const poseOf = (k: number[]): Pose => ({ x: k[1], y: k[2], z: k[3], yaw: k[4] ?? 0, pitch: k[5] ?? 0 });
function sample(keys: Key[], t: number): Pose {
  if (!keys.length) return { x: 0.5, y: 0.5, z: 1, yaw: 0, pitch: 0 };
  if (t <= keys[0][0]) return poseOf(keys[0]);
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b[0]) {
      const l = Math.min(1, Math.max(0, (t - a[0]) / Math.max(1e-3, b[0] - a[0])));
      const k = l * l * l * (l * (6 * l - 15) + 10);   // smootherstep: glides in and out
      const pa = poseOf(a), pb = poseOf(b);
      return { x: pa.x + (pb.x - pa.x) * k, y: pa.y + (pb.y - pa.y) * k, z: pa.z + (pb.z - pa.z) * k, yaw: pa.yaw + (pb.yaw - pa.yaw) * k, pitch: pa.pitch + (pb.pitch - pa.pitch) * k };
    }
  }
  return poseOf(keys[keys.length - 1]);
}

function studio(renderer: THREE.WebGLRenderer) {
  // Soft studio reflections, fixed in the world: a big softbox above-left, a strip on the right, a low fill.
  const s = new THREE.Scene(); s.background = new THREE.Color('#5a5852');
  const box = (w: number, h: number, x: number, y: number, z: number, i: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  box(9, 12, -5, 8, 9, 14); box(3, 18, 9, 1, 6, 8); box(14, 3, 0, -9, 6, 1.6); box(20, 20, 0, 0, -14, 1.1);
  // a broad, soft wash all round (a white cyclorama): the dark aluminium reads as
  // dark grey with a soft gradient along its edges, like the 2D frame, not a black void
  box(40, 40, 0, 0, 16, 0.55); box(7, 30, -11, 0, 2, 2.2);   // a dim wash, and a broad side panel for a soft rim light (a thin strip glinted and flickered)
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(s, 0.02).texture; pm.dispose();
  return env;
}

// The renderer, studio light, shadow and phone model: what each live phone needs
// (and the costly part: a WebGL context, ~15 shader programs, the reflections).
interface Stage { renderer: THREE.WebGLRenderer; scene: THREE.Scene; phone: ReturnType<typeof buildIPhone18Pro>; cam: THREE.PerspectiveCamera; env: THREE.Texture }
function makeStage(canvas: HTMLCanvasElement, preserve: boolean, finish: 'black'): Stage | null {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: preserve }); }
  catch { return null; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
  // The soft shadow (a blurred VSM pass) is redrawn only when the phone moves.
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const env = studio(renderer);
  scene.environment = env;
  const key = new THREE.DirectionalLight('#fff8ee', 2.2); key.position.set(-180, 270, 210); scene.add(key);
  const rim = new THREE.DirectionalLight('#ffffff', 0.9); rim.position.set(300, 30, 90); scene.add(rim);
  scene.add(new THREE.HemisphereLight('#ffffff', '#d8c98a', 0.6));
  // The phone's soft shadow on the backdrop, nothing else of the plane: from a
  // light just above the camera (adds no light itself) onto a plane close behind
  // the phone, so it's soft and close, just under the phone, like the 2D frame's.
  const shade = new THREE.DirectionalLight('#fff', 0.0001); shade.position.set(-20, 140, 400); shade.castShadow = true;
  shade.shadow.mapSize.set(1024, 1024); shade.shadow.radius = 22; shade.shadow.blurSamples = 20;
  Object.assign(shade.shadow.camera, { left: -140, right: 140, top: 140, bottom: -140, near: 100, far: 700 });
  scene.add(shade);
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.ShadowMaterial({ opacity: 0.16 }));
  catcher.position.z = -24; catcher.receiveShadow = true; scene.add(catcher);
  const phone = buildIPhone18Pro(finish);
  phone.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  scene.add(phone.group);
  const cam = new THREE.PerspectiveCamera(FOV, 1, 10, 3000);
  return { renderer, scene, phone, cam, env };
}

export interface Phone3D { destroy(): void; freeze(): void }
// still: draw the rest pose once (once its poster has loaded) and resolve;
// the caller copies the picture and destroys it. firstFrame: told after the
// first draw (phones swap their still for the live canvas then).
export function mountPhone3D(frame: HTMLElement, opts: { still?: boolean; firstFrame?: () => void; shared?: Stage } = {}): Promise<Phone3D | null> {
  const video = frame.querySelector('video');
  const canvas = opts.shared ? opts.shared.renderer.domElement : frame.querySelector<HTMLCanvasElement>('canvas.phone-3d');
  if (!video || !canvas) return Promise.resolve(null);
  const ac = new AbortController(), on = { signal: ac.signal };
  const observers: { disconnect(): void }[] = [];
  let keys: Key[] = [], rest: number[] | null = null;
  try {
    keys = JSON.parse(frame.dataset.camera3d || '[]');
    rest = frame.dataset.rest3d ? JSON.parse(frame.dataset.rest3d) : null;
  } catch { /* keep defaults */ }

  const stage = opts.shared ?? makeStage(canvas, !!opts.still, (frame.dataset.finish as 'black') || 'black');
  if (!stage) { frame.classList.add('no-3d'); return Promise.resolve(null); }   // no WebGL: the flat poster under it shows instead
  const { renderer, scene, phone, cam, env } = stage;
  renderer.shadowMap.needsUpdate = true;

  // The screen: the poster at rest, the video while it has frames.
  const aniso = renderer.capabilities.getMaxAnisotropy();
  // The recording is shown much smaller than its pixels: mipmapped and anisotropic, so small text stays smooth.
  const vtex = new THREE.VideoTexture(video); vtex.colorSpace = THREE.SRGBColorSpace;
  vtex.generateMipmaps = true; vtex.minFilter = THREE.LinearMipmapLinearFilter; vtex.anisotropy = aniso;
  let ptex: THREE.Texture | null = null;
  const loader = new THREE.TextureLoader();
  let posterReady: () => void = () => {};
  const posterLoaded = new Promise<void>((r) => { posterReady = r; });
  const loadPoster = () => {
    const url = video.poster; if (!url) { posterReady(); return; }
    loader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; ptex?.dispose(); ptex = t; if (!showingVideo) { phone.setScreen(t); wake(); } posterReady(); }, undefined, () => posterReady());
  };
  let showingVideo = false;
  const useVideo = (on: boolean) => { showingVideo = on; phone.setScreen(on ? vtex : ptex); wake(); };
  if (!opts.still) {
    video.addEventListener('playing', () => useVideo(true), on);
    video.addEventListener('seeked', () => { if (video.readyState >= 2) useVideo(true); }, on);
    video.addEventListener('emptied', () => useVideo(false), on);
    // (a phone's live canvas starts on a cover that's already playing)
    if (!video.paused && video.readyState >= 2) queueMicrotask(() => useVideo(true));
  }
  const mo = new MutationObserver(loadPoster); mo.observe(video, { attributes: true, attributeFilter: ['poster'] }); observers.push(mo);   // light/dark swaps
  loadPoster();

  // Size: the canvas fills the cover; the camera's distance puts the phone at FILL of its height at zoom 1.
  let W = 1, H = 1;
  // Resizing the canvas clears it and costs a full redraw, and opening a cover
  // resizes it every frame: the phone blanked out and the opening stalled. While
  // the cover is moving, the canvas just stretches with it (CSS, like an image);
  // once it has been still for a moment it's redrawn at its new size.
  const resizeNow = () => {
    const r = frame.getBoundingClientRect(); W = Math.max(1, frame.clientWidth); H = Math.max(1, frame.clientHeight);
    if (!r.width) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);   // (this clears the canvas, so draw straight after, before it paints)
    cam.aspect = W / H; cam.updateProjectionMatrix();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (visible) step(performance.now()); else dirty = true;
  };
  let rt = 0;
  const resize = () => { clearTimeout(rt); rt = window.setTimeout(resizeNow, 140); };
  const ro = new ResizeObserver(resize); ro.observe(frame); observers.push(ro);

  const base = (L / FILL) / 2 / Math.tan(FOV * Math.PI / 360);   // distance at zoom 1
  const restPose: Pose = rest ? { x: rest[0], y: rest[1], z: rest[2], yaw: rest[3] ?? 0, pitch: rest[4] ?? 0 } : { x: 0.5, y: 0.5, z: 1, yaw: 0, pitch: 0 };
  const cur = { ...restPose };
  let raf = 0, last = 0, visible = true, dirty = true, first = true, t0 = performance.now();
  // A smooth clock for the shot: video.currentTime only moves when the video
  // shows a new frame (30 a second), so aiming straight at it made the camera
  // step every few display frames, which read as flicker. This one runs at the
  // display's own rate and is eased back toward the video's time.
  let clock = video.currentTime;
  const playing = () => !video.paused && !video.ended && showingVideo;
  let frozen = false;   // holding its last frame (a phone's viewer flying home)
  const step = (now: number) => {
    raf = 0;
    if (frozen) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60); last = now;
    const scrub = video.dataset.scrubbing !== undefined;
    const vt = video.currentTime;
    if (playing() && !scrub) {
      clock += dt * (video.playbackRate || 1);
      if (Math.abs(vt - clock) > 0.25) clock = vt;      // a seek or the loop: jump
      else clock += (vt - clock) * (1 - Math.exp(-dt * 4));
    } else clock = vt;
    const tg = playing() || video.dataset.held !== undefined ? sample(keys, clock) : restPose;
    const f = scrub || reduce ? 1 : 1 - Math.exp(-dt * 3);
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch'] as const) cur[k] += (tg[k] - cur[k]) * f;
    // a slight breath, only while it plays
    const b = playing() && !reduce ? (now - t0) / 1000 : 0;
    const zoom = cur.z * (1 + 0.012 * Math.sin(b * 0.55));
    // The turn is set per shot and held still between moves (a constant drift
    // slid the rim's highlight across pixels, which flickered).
    const rx = cur.pitch * Math.PI / 180, ry = -cur.yaw * Math.PI / 180;
    if (rx !== phone.group.rotation.x || ry !== phone.group.rotation.y) renderer.shadowMap.needsUpdate = true;
    phone.group.rotation.set(rx, ry, 0, 'YXZ');
    const fy = (0.5 - cur.y) * L, fx = (cur.x - 0.5) * 71.85;
    cam.position.set(fx, fy, base / zoom); cam.lookAt(fx, fy, 0);
    renderer.render(scene, cam);
    dirty = false;
    if (first) { first = false; opts.firstFrame?.(); }
    const settled = Math.abs(tg.x - cur.x) < 1e-4 && Math.abs(tg.y - cur.y) < 1e-4 && Math.abs(tg.z - cur.z) < 1e-4 && Math.abs(tg.yaw - cur.yaw) < 1e-3 && Math.abs(tg.pitch - cur.pitch) < 1e-3;
    if (visible && (playing() || !settled)) raf = requestAnimationFrame(step);
  };
  // Asked to draw: now if it's on screen, else on coming back into view. A
  // WebGL canvas keeps its last picture, so scrolling past doesn't redraw it.
  function wake() { dirty = true; if (!raf && visible) { last = 0; raf = requestAnimationFrame(step); } }
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && (dirty || playing()) && !raf) { last = 0; raf = requestAnimationFrame(step); }
  });
  if (!opts.still) {
    io.observe(frame); observers.push(io);
    video.addEventListener('play', () => { t0 = performance.now(); wake(); }, on);
    for (const e of ['pause', 'seeked', 'timeupdate']) video.addEventListener(e, wake, on);
  }
  let gone = false;
  const destroy = () => {
    if (gone) return; gone = true;
    cancelAnimationFrame(raf); raf = 0; clearTimeout(rt);
    observers.forEach((o) => o.disconnect()); ac.abort();
    vtex.dispose(); ptex?.dispose();
    if (opts.shared) { phone.setScreen(null); return; }   // the shared stage stays, for the next cover
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const mat of ([] as THREE.Material[]).concat((m.material as THREE.Material | THREE.Material[]) || [])) mat.dispose();
    });
    env.dispose(); renderer.dispose(); renderer.forceContextLoss();
  };
  // Compile its shaders off the main thread where the browser can
  // (KHR_parallel_shader_compile), then draw; so starting a phone doesn't stall.
  // A still waits for its poster first, so the picture it leaves has the screen in it.
  const ready = renderer.compileAsync(scene, cam).catch(() => {});
  return (opts.still ? Promise.all([ready, posterLoaded]) : ready).then(() => {
    if (gone) return null;
    visible = true; resizeNow();
    return { destroy, freeze() { frozen = true; cancelAnimationFrame(raf); raf = 0; } };
  });
}

export function mountPhones3D(root: ParentNode = document) {
  const frames = [...root.querySelectorAll<HTMLElement>('.glass-frame[data-device="iphone-3d"]')];
  if (!frames.length) return;
  if (document.documentElement.classList.contains('mobile')) return phones(frames);
  desktop(frames);
}

// Desktop: one live phone for all the 3D covers. At rest each cover shows its
// pre-rendered picture (the same image). The one WebGL stage (context, shaders,
// model, reflections) is built once, in a quiet moment after the covers have
// slid in, and its canvas moves to whichever cover is playing (hovered or
// open), fading in over the picture, and back out to it when it stops. (Each
// cover used to build its own: six contexts, ~90 shader programs on load.)
function desktop(frames: HTMLElement[]) {
  for (const f of frames) { const c = f.querySelector<HTMLCanvasElement>('canvas.phone-3d'); if (c) c.style.display = 'none'; }
  const proto = frames[0].querySelector<HTMLCanvasElement>('canvas.phone-3d');
  const canvas = document.createElement('canvas');
  if (proto) for (const a of proto.attributes) if (a.name !== 'style') canvas.setAttribute(a.name, a.value);   // its class and Astro's scoping attribute
  canvas.style.opacity = '0';
  let stage: Promise<Stage | null> | null = null;
  const build = () => stage ??= new Promise<Stage | null>((res) => whenQuiet(() => {
    const st = makeStage(canvas, false, 'black');
    if (!st) { res(null); return; }
    st.renderer.compileAsync(st.scene, st.cam).catch(() => {}).then(() => res(st));
  }));
  let current: HTMLElement | null = null, handle: Phone3D | null = null, token = 0, fadeT = 0;
  const pic = (f: HTMLElement) => f.querySelector<HTMLImageElement>('img.phone-3d-still');
  const release = () => { handle?.destroy(); handle = null; if (current) { const img = pic(current); if (img) img.style.visibility = ''; } current = null; };
  const attach = async (f: HTMLElement) => {
    if (current === f) {   // back before it had faded out
      clearTimeout(fadeT); canvas.style.transition = 'opacity 0.25s ease-out'; canvas.style.opacity = '1';
      fadeT = window.setTimeout(() => { const img = pic(f); if (current === f && img) img.style.visibility = 'hidden'; }, 270);
      return;
    }
    const my = ++token;
    const st = await build();
    if (!st || my !== token) return;
    const video = f.querySelector('video');
    if (!video || video.paused) return;   // stopped before the stage was ready
    clearTimeout(fadeT); release();
    current = f;
    canvas.style.transition = ''; canvas.style.opacity = '0';
    (pic(f) ?? f.querySelector('canvas.phone-3d'))!.after(canvas);
    handle = await mountPhone3D(f, { shared: st, firstFrame: () => {
      if (current !== f) return;
      requestAnimationFrame(() => {
        canvas.style.transition = 'opacity 0.25s ease-out'; canvas.style.opacity = '1';
        // Once it's fully in, the picture under it goes (the camera then moves off the rest pose).
        clearTimeout(fadeT); fadeT = window.setTimeout(() => { const img = pic(f); if (current === f && img) img.style.visibility = 'hidden'; }, 270);
      });
    } });
    if (my !== token) { handle?.destroy(); handle = null; }
  };
  const detach = (f: HTMLElement) => {
    if (current !== f) return;
    ++token;
    // Back to the picture: the camera eases home to the rest pose (the picture's)
    // as the live phone fades out over it.
    clearTimeout(fadeT);
    const img = pic(f); if (img) img.style.visibility = '';
    canvas.style.transition = 'opacity 0.35s ease-in'; canvas.style.opacity = '0';
    fadeT = window.setTimeout(() => { if (current === f && f.querySelector('video')?.paused !== false) release(); }, 600);
  };
  for (const f of frames) {
    const v = f.querySelector('video'); if (!v) continue;
    v.addEventListener('play', () => attach(f));
    v.addEventListener('pause', () => detach(f));
    v.addEventListener('emptied', () => detach(f));
  }
  // Built ahead, once the covers have slid in (work-strip.ts sends work:entered; at most 4s).
  let go = false;
  const once = () => { if (!go) { go = true; build(); } };
  addEventListener('work:entered', once, { once: true });
  setTimeout(once, 4000);
}

// Phones: iOS gives a page little graphics memory and takes WebGL contexts
// back without warning (the canvas just goes blank: covers, and the open
// viewer, vanished). There each phone in the list is drawn once and kept as
// a picture, its context released; only the cover that's open gets a live
// one, released again once it's back in the list. If iOS takes that one
// back, its picture shows instead.
function phones(frames: HTMLElement[]) {
  frames.forEach((f) => { still(f); liveWhenOpen(f); });
}

// A fresh canvas in place of a used one (a released context can't be reused).
function freshCanvas(frame: HTMLElement) {
  const old = frame.querySelector<HTMLCanvasElement>('canvas.phone-3d')!;
  const c = document.createElement('canvas');
  // All its attributes: the class, and Astro's scoping attribute, without
  // which the component's styles (absolute, filling the cover) don't apply.
  for (const a of old.attributes) if (a.name !== 'style') c.setAttribute(a.name, a.value);
  old.replaceWith(c);
  return c;
}
function pictureOf(frame: HTMLElement) {
  let img = frame.querySelector<HTMLImageElement>('img.phone-3d-still');
  if (!img) {
    img = document.createElement('img');
    const c = frame.querySelector('canvas.phone-3d')!;
    for (const a of c.attributes) if (a.name !== 'style') img.setAttribute(a.name, a.value);   // (Astro's scoping attribute too)
    img.className = 'phone-3d phone-3d-still'; img.alt = '';
    c.before(img);
  }
  return img;
}
// The rest pose drawn once, kept as a picture, the context released.
async function still(frame: HTMLElement) {
  if (frame.querySelector('img.phone-3d-still[data-baked]')) {   // rendered ahead: nothing to draw here
    const img = frame.querySelector<HTMLImageElement>('img.phone-3d-still')!;
    await img.decode().catch(() => {});
    frame.querySelector<HTMLCanvasElement>('canvas.phone-3d')!.style.visibility = 'hidden';
    frame.dispatchEvent(new Event('phone-still'));
    return;
  }
  const h = await mountPhone3D(frame, { still: true });
  if (!h) return;
  const canvas = frame.querySelector<HTMLCanvasElement>('canvas.phone-3d')!;
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
  h.destroy();
  if (blob) {
    const img = pictureOf(frame);
    const old = img.src; img.src = URL.createObjectURL(blob);
    if (old.startsWith('blob:')) URL.revokeObjectURL(old);
    await img.decode().catch(() => {});
  }
  frame.dispatchEvent(new Event('phone-still'));   // the page's entrance waits for the ones on screen (WorkStrip.astro)
  // The picture shows; the canvas waits, empty (unless the cover opened while
  // this was drawing: then a live phone has its own canvas already).
  if (canvas.isConnected) freshCanvas(frame).style.visibility = 'hidden';
  else { const img = frame.querySelector<HTMLImageElement>('img.phone-3d-still'); if (img && frame.querySelector<HTMLCanvasElement>('canvas.phone-3d')!.style.visibility !== 'hidden') img.style.visibility = 'hidden'; }
}
// Open (its video plays): a live phone on a fresh canvas, shown over the
// picture from its first frame. Back in the list (the video unloaded): released.
function liveWhenOpen(frame: HTMLElement) {
  const video = frame.querySelector('video');
  if (!video) return;
  let live: Phone3D | null = null, starting = false;
  const end = () => {
    live?.destroy(); live = null;
    const c = freshCanvas(frame); c.style.visibility = 'hidden';
    const img = frame.querySelector<HTMLImageElement>('img.phone-3d-still'); if (img) img.style.visibility = '';
  };
  const cover = frame.closest<HTMLElement>('.cover');
  // Closing (work-strip.ts): hold the last frame for the flight home.
  cover?.addEventListener('viewer-closing', () => live?.freeze());
  video.addEventListener('play', async () => {
    if (live || starting) return;
    starting = true;
    // Started once the cover has finished opening, not during it: building a
    // live phone is the heaviest thing here, and the picture is the same until then.
    await Promise.all((cover?.getAnimations() ?? []).map((a) => a.finished.catch(() => {})));
    if (video.paused) { starting = false; return; }   // closed before it finished opening
    const c = freshCanvas(frame); c.style.visibility = 'hidden';
    c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); end(); });   // taken back by iOS: the picture again
    const h = await mountPhone3D(frame, { firstFrame: () => {
      c.style.visibility = '';
      const img = frame.querySelector<HTMLImageElement>('img.phone-3d-still'); if (img) img.style.visibility = 'hidden';
    } });
    starting = false;
    if (!h) return;
    if (video.paused && video.readyState === 0) { h.destroy(); end(); return; }   // closed while it was starting
    live = h;
  });
  video.addEventListener('emptied', () => { if (live) end(); });
}
