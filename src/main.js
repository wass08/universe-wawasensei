import * as THREE from 'three/webgpu';
import { BEATS, SCREEN, cameraAt, domAt, focusAt, frameRect, promptAt, stateAt, veilAt, worldAt, zoomed } from './timeline.js';
import { U } from './uniforms.js';
import { noiseVolume } from './noise.js';
import { bakeGalaxies } from './galaxyMap.js';
import { cosmicWeb } from './web.js';
import { heroStars } from './stars.js';
import { deepField, nodeGalaxies } from './field.js';
import { fireball } from './fireball.js';
import { filaments } from './gas.js';
import { heroGalaxy } from './disc.js';
import { diveField } from './dive.js';
import { earth } from './earth.js';
import { city } from './city.js';
import { room } from './room.js';
import { clouds, defocus, develop, shutter } from './lens.js';
import { createPrompt } from './prompt.js';
import { bytes, download, filesFor, release } from './files.js';
import manifest from '../capture.json';

const query = new URLSearchParams(location.search), CAPTURE = query.has('capture');
const app = document.querySelector('#app'), sheet = document.querySelector('#prompt'), setPrompt = createPrompt(sheet);
const phone = matchMedia('(pointer: coarse)').matches;
const quality = query.get('q') ?? (CAPTURE || !phone ? 'high' : 'low');
const Q = quality === 'low'
  ? { web: 200_000, stars: 80_000, map: 1024, fire: 28, gas: 7, field: 14_000, nodes: 60, dive: 6000, earth: '4k', buildings: 0.45, trees: 1800, lamps: 7000, cars: 2600, hair: 5000, dpr: 1.5 }
  : { web: 700_000, stars: 260_000, map: 3072, fire: 32, gas: 11, field: 30_000, nodes: 170, dive: 16_000, earth: '8k', buildings: 1, trees: 6000, lamps: 26_000, cars: 9000, hair: 14_000, dpr: 2 };

const opts = { exposure: 1, grain: 1, blur: 1, showPrompt: true, timeOffset: 0 };
const SHUTTER = 1 / 90;
const ONLY = query.get('only')?.split(','); // review aid: ?only=web,disc
let renderer, pipeline, camera, layers, worlds, targets, passes, measure;

const loading = document.querySelector('#loading'), statusText = document.querySelector('#status'), track = loading.querySelector('.track'), note = document.querySelector('#note');
const pause = ms => new Promise(r => setTimeout(r, ms));
let stopped = false;
function progress(k) {
  if (stopped) return; // other downloads may still be running after a failure
  const percent = Math.round(k * 100);
  track.firstElementChild.style.transform = `scaleX(${k})`;
  track.setAttribute('aria-valuenow', percent);
  statusText.textContent = k < 1 ? `Loading the universe ${percent}%` : 'Almost there';
}
const MESSAGES = {
  unsupported: 'This 3D scene needs WebGPU or WebGL 2, and this browser has neither. Try the latest Chrome, Edge or Safari.',
  network: 'Some files did not arrive. Check your connection and try again.',
  lost: 'The graphics stopped on this device. Try again, or open the page on a computer.',
};
function fail(e) {
  console.error(e);
  stopped = true;
  window.failed(MESSAGES[e.kind] ?? 'This 3D scene could not start here. Try the latest Chrome, Edge or Safari.');
}
async function supported() {
  const adapter = query.has('webgl') ? null : await navigator.gpu?.requestAdapter().catch(() => null);
  if (!adapter && !document.createElement('canvas').getContext('webgl2')) throw Object.assign(new Error('No WebGPU, no WebGL 2'), { kind: 'unsupported' });
}

function resize(width, height, dpr) {
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  const w = Math.floor(width * dpr), h = Math.floor(height * dpr);
  U.res.value.set(w, h);
  camera.aspect = width / height;
  for (const [k, t] of Object.entries(targets)) t.setSize(k === 'gas' ? w >> 1 : w, k === 'gas' ? h >> 1 : h);
  sheet.style.transform = '';
  setPrompt(0, true);
  measure(app);
}
// Live only: never draw more than about 3.2 million pixels, whatever the screen.
function fit() {
  const w = app.clientWidth, h = app.clientHeight;
  resize(w, h, Math.min(devicePixelRatio, Q.dpr, Math.sqrt(3.2e6 / (w * h))));
}

const eye = new THREE.PerspectiveCamera(), Z = new THREE.Vector3(0, 0, 1);
function aim(cam, t, world) {
  const c = cameraAt(t, camera.aspect);
  cam.position.fromArray(c.position);
  cam.lookAt(...c.target);
  cam.rotateOnAxis(Z, c.roll);
  cam.updateMatrixWorld();
  return c;
}

// Puts the page's own prompt exactly on the 3D monitor.
const M = new THREE.Matrix4(), T = new THREE.Matrix4();
function onScreen() {
  const w = app.clientWidth, h = app.clientHeight, r = frameRect(camera.aspect);
  M.set(w / 2, 0, 0, w / 2, 0, -h / 2, 0, h / 2, 0, 0, 1, 0, 0, 0, 0, 1);
  M.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(T.makeTranslation(SCREEN.x, SCREEN.y, SCREEN.z));
  M.multiply(T.set(r.w / w, 0, 0, -r.w / 2, 0, -r.h / h, 0, r.h / 2, 0, 0, 1, 0, 0, 0, 0, 1));
  const e = M.elements, k = 1 / e[15];
  // Flatten depth: only x, y and the perspective row matter.
  return `matrix3d(${[e[0], e[1], 0, e[3], e[4], e[5], 0, e[7], 0, 0, 1, 0, e[12], e[13], 0, e[15]].map(v => (v * k).toFixed(9)).join(',')})`;
}

function into(target, scene) {
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
}

// Everything on screen is a function of t: any frame can be drawn in any order.
function draw(time) {
  const t = ((time % BEATS.end) + BEATS.end) % BEATS.end, world = worldAt(t), before = Math.max(t - SHUTTER, { cosmos: 0, earth: BEATS.star, city: BEATS.clouds }[world]);
  const s = stateAt(t), p = stateAt(t - SHUTTER), veil = veilAt(t);
  const c = aim(camera, t);
  Object.assign(camera, { fov: c.fov, near: c.near, far: c.far });
  camera.updateProjectionMatrix();
  aim(eye, before);
  const e = camera.matrixWorld.elements;
  U.time.value = t;
  U.view.value.copy(camera.matrixWorldInverse);
  U.viewPrev.value.copy(eye.matrixWorld).invert();
  U.reproject.value.multiplyMatrices(U.viewPrev.value, camera.matrixWorld);
  U.proj.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
  U.camPos.value.copy(camera.position);
  U.camRight.value.set(e[0], e[1], e[2]);
  U.camUp.value.set(e[4], e[5], e[6]);
  U.camFwd.value.set(-e[8], -e[9], -e[10]);
  for (const k of ['u', 'a', 'D', 'heat', 'spark', 'flash', 'plasma', 'mist', 'web', 'form', 'heroLight', 'dive']) U[k].value = s[k];
  U.aPrev.value = p.a; U.DPrev.value = p.D; U.formPrev.value = p.form;
  U.magnify.value = Math.exp(zoomed(t));
  U.exposure.value = opts.exposure; U.grain.value = opts.grain; U.blur.value = opts.blur;
  U.frame.value = Math.round(t * 60) % 997;
  U.sun.value.fromArray(veil.sun); U.cloud.value = veil.cloud; U.cloudPhase.value = veil.cloudPhase;

  renderer._animation.nodes.nodeFrame.update();
  if (world === 'cosmos') {
    layers.web.forEach(m => { m.visible = s.web > 0.001; });
    layers.gas.visible = s.mist > 0.001;
    layers.fire.visible = s.plasma > 0.001 || s.spark > 0.0005;
    layers.disc.visible = s.heroLight > 0.0005;
    layers.stars.visible = layers.disc.visible && s.dive < 0.99;
    layers.dive.forEach(m => { m.visible = s.dive > 0.001; });
    layers.deep.visible = s.u > 1.4;
    layers.nodes.forEach(n => { n.visible = s.u > 1.8 && s.dive < 0.99; });
    if (ONLY) for (const [k, l] of Object.entries(layers)) if (!ONLY.includes(k)) [l].flat().forEach(m => { m.visible = false; });
    U.zoom.value = zoomed(t) - zoomed(before);
    into(targets.gas, worlds.gas);
    into(targets.world, worlds.cosmos);
    passes.zoom.render(renderer);
  } else if (world === 'earth') {
    const h = q => Math.hypot(...cameraAt(q, camera.aspect).position) - (t > 9.6 ? 1 : 0);
    U.zoom.value = Math.log(h(before) / h(t)) * (1 - 0.45 * THREE.MathUtils.smoothstep(t, 9.9, 10.5));
    renderer.setRenderTarget(targets.gas); passes.clouds.render(renderer);
    into(targets.world, worlds.earth);
    passes.zoom.render(renderer);
  } else {
    const handover = domAt(t), inside = c.distance < 160;
    worlds.room.visible = inside;
    U.focus.value = focusAt(t, c.distance);
    U.aperture.value = 17 * (1 - THREE.MathUtils.smoothstep(t, 15.25, 15.55));
    U.text.value = opts.showPrompt ? 1 - handover : 0; U.caret.value = promptAt(t).caret ? 1 : 0;
    U.glass.value = 1 - THREE.MathUtils.smoothstep(t, 15.2, 15.58);
    renderer.setRenderTarget(targets.gas); passes.clouds.render(renderer);
    into(targets.city, worlds.city);
    renderer.setRenderTarget(targets.focus); passes.defocus.render(renderer);
    renderer.setRenderTarget(targets.lens); passes.depth.render(renderer);
  }
  renderer.setRenderTarget(null);
  pipeline.render();

  // The page's prompt: flat at the start of the loop, lying on the monitor at the end.
  const end = world === 'city', hand = end ? domAt(t) : 1;
  setPrompt(end ? t - BEATS.end + 100 * BEATS.end : t, opts.showPrompt, end ? hand : null);
  sheet.style.transform = end && hand > 0 && t < BEATS.screen ? onScreen() : '';
}
const settled = () => renderer.backend.device?.queue?.onSubmittedWorkDone?.() ?? Promise.resolve();

async function load() {
  const textures = new THREE.TextureLoader();
  const map = async (url, color) => {
    const t = await textures.loadAsync(url);
    t.anisotropy = 8; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };
  const [day, night, dayNY, nightNY, extra, glow, buildings, streets, brick, cloud] = await Promise.all([
    map(`/earth/day_${Q.earth}.jpg`, true), map(`/earth/night_${Q.earth}.jpg`, true), map('/earth/day_ny.jpg', true), map('/earth/night_ny.jpg', true), map('/earth/relief_water_clouds_4k.jpg'),
    map('/city/streetlight.jpg'), bytes('/city/buildings.bin'), bytes('/city/streets.bin'), map('/room/textures/red_brick_03_Diffuse.jpg', true),
    map('/space/tarantula_starless.jpg'),
  ]);
  day.wrapS = night.wrapS = extra.wrapS = brick.wrapS = brick.wrapT = THREE.RepeatWrapping;
  cloud.wrapS = cloud.wrapT = THREE.MirroredRepeatWrapping;
  glow.flipY = false;
  return { cloud, earth: { day, night, dayNY, nightNY, extra }, city: { glow, buildings, streets, brick } };
}

async function init() {
  await supported();
  renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: 'high-performance', forceWebGL: query.has('webgl') });
  await renderer.init();
  const lost = renderer.onDeviceLost;
  renderer.onDeviceLost = info => { lost.call(renderer, info); if (info.reason !== 'destroyed') fail(Object.assign(new Error('Device lost'), { kind: 'lost' })); };
  app.dataset.backend = renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2';
  app.dataset.quality = quality;
  app.prepend(renderer.domElement);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 1000);
  await Promise.all(["600 40px 'Inter'", "500 40px 'JetBrains Mono'"].map(f => document.fonts.load(f)));

  note.hidden = renderer.backend.isWebGPUBackend === true;
  await download(filesFor(Q.earth), progress);
  await pause(30); // the next part is heavy: let the page show it first
  const files = await load(), noise = noiseVolume(), maps = bakeGalaxies(renderer, Q.map);
  const { layer: web, peaks } = cosmicWeb(Q.web, noise);
  layers = {
    web, deep: deepField(Q.field), nodes: nodeGalaxies(peaks, maps.field, Q.nodes), fire: fireball(noise, Q.fire), gas: filaments(noise, files.cloud, Q.gas),
    disc: heroGalaxy(maps.hero, noise), stars: heroStars(Q.stars, maps.hero), dive: diveField(Q.dive, noise),
  };
  const black = () => Object.assign(new THREE.Scene(), { background: new THREE.Color(0) });
  worlds = { cosmos: black(), gas: black(), earth: black(), city: new THREE.Scene() };
  worlds.gas.add(layers.fire, layers.gas);
  worlds.cosmos.add(...Object.entries(layers).flatMap(([k, l]) => (k === 'fire' || k === 'gas' ? [] : l)));
  worlds.earth.add(earth(files.earth, noise));
  const inside = await room(Q, noise);
  worlds.room = inside.group; measure = inside.measure;
  const town = city(files.city, Q, noise);
  if (ONLY) for (const [k, l] of Object.entries(town)) [l].flat().forEach(m => { m.visible = ONLY.includes(k); });
  worlds.city.add(...Object.values(town).flat(), inside.group);

  const target = o => new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, ...o });
  targets = { world: target(), gas: target(), city: target({ depthBuffer: true, samples: 4 }), focus: target(), lens: target() };
  passes = { zoom: shutter(targets.world.texture, false), defocus: defocus(targets.city.texture), depth: shutter(targets.focus.texture, true) };
  for (const k of ['zoom']) { const q = passes[k]; passes[k] = { render: r => { r.setRenderTarget(targets.lens); q.render(r); } }; }
  passes.clouds = clouds(noise, CAPTURE ? 32 : 20);
  pipeline = develop(renderer, targets.lens.texture, targets.gas.texture);

  release();
  // Draw each phase once so nothing compiles during the sequence.
  app.style.visibility = 'hidden';
  if (!CAPTURE) fit(); else resize(640, 360, 1);
  for (const t of [0, 2.2, 2.9, 4.4, 7.6, 9.5, 11.6, 14, 15.5, 0]) { draw(t); await settled(); }
  app.style.visibility = '';
}

function play() {
  let start = performance.now();
  let held = query.has('t') ? Number(query.get('t')) || 0 : null;
  const frame = now => {
    if (stopped) return;
    const t = held ?? Math.max(0, (now - start) / 1000) % BEATS.end;
    app.dataset.time = t.toFixed(2);
    draw(t);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  const restart = () => { held = null; start = performance.now(); };
  addEventListener('resize', fit);
  app.addEventListener('click', restart);
  addEventListener('keydown', e => { if (e.target.closest?.('#credits')) return; if (e.key === 'r' || e.key === ' ') restart(); });
}

function captureApi() {
  document.body.classList.add('capture');
  return {
    shots: manifest.shots.map(s => s.id),
    async setup(id, params = {}) {
      const shot = manifest.shots.find(s => s.id === id);
      if (!shot) throw new Error(`Unknown shot ${id}`);
      const { width = 1920, height = 1080, ...rest } = params;
      const next = Object.fromEntries(Object.entries(manifest.controls).map(([k, c]) => [k, c.default]));
      for (const [k, v] of Object.entries({ ...shot.params, ...rest })) {
        const c = manifest.controls[k];
        if (!c) throw new Error(`Unknown param ${k}. Known: ${Object.keys(manifest.controls).join(', ')}`);
        if (typeof v !== c.type || (c.type === 'number' && !(v >= c.min && v <= c.max))) throw new Error(`Bad value for ${k}: ${v}`);
        next[k] = v;
      }
      Object.assign(opts, next);
      Object.assign(app.style, { inset: 'auto', left: 0, top: 0, width: `${width}px`, height: `${height}px` });
      resize(width, height, 1);
      await this.renderFrame(0);
      await this.renderFrame(0);
    },
    async renderFrame(t) { draw(t + opts.timeOffset); await settled(); },
  };
}

if (query.get('ui') === '0') document.body.classList.add('bare');
const ready = init();
if (CAPTURE) window.capture = { ready, ...captureApi() };
ready.then(() => {
  app.dataset.ready = 'true';
  loading.hidden = true;
  setTimeout(() => { note.hidden = true; }, 6000);
  if (!CAPTURE) play();
}).catch(fail);
