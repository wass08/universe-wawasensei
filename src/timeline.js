// Pure functions of sequence time (seconds). Nothing here reads a clock.
export const LINES = ['make me a universe,', 'make no mistakes'];
export const TEXT = LINES.join('');
export const BEATS = {
  typeStart: 0.3, enter: 1.44, promptGone: 1.68, bang: 2, galaxy: 6.4, star: 8.2, earth: 9.1, clouds: 11, window: 13.5, person: 14, screen: 15.6, end: 16,
};

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const s = clamp((x - a) / (b - a)); return s * s * (3 - 2 * s); };
export const smoother = (a, b, x) => { const s = clamp((x - a) / (b - a)); return s * s * s * (s * (s * 6 - 15) + 10); };
export const mix = (a, b, s) => a + (b - a) * s;

// Monotone cubic through [x, y] knots: never overshoots, continuous speed, still at the last knot.
export function curve(knots, moving = false) {
  const n = knots.length, h = [], d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { h[i] = knots[i + 1][0] - knots[i][0]; d[i] = (knots[i + 1][1] - knots[i][1]) / h[i]; }
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) continue;
    const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1];
    m[i] = (a + b) / (a / d[i - 1] + b / d[i]);
  }
  if (moving) m[0] = d[0];
  return x => {
    if (x <= knots[0][0]) return knots[0][1] + m[0] * (x - knots[0][0]);
    if (x >= knots[n - 1][0]) return knots[n - 1][1];
    let i = 0;
    while (x > knots[i + 1][0]) i++;
    const s = (x - knots[i][0]) / h[i], s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * knots[i][1] + (s3 - 2 * s2 + s) * h[i] * m[i] + (3 * s2 - 2 * s3) * knots[i + 1][1] + (s3 - s2) * h[i] * m[i + 1];
  };
}

// Uneven but fixed key timing; a short breath after the comma.
const KEY_TIMES = (() => {
  const gaps = [...TEXT].map((c, i) => {
    const h = Math.abs(Math.sin((i + 1) * 78.233) * 43758.5453) % 1;
    return (0.6 + h * 0.8) * (c === ' ' ? 1.25 : 1) + (TEXT[i - 1] === ',' ? 5 : 0);
  });
  const total = gaps.reduce((a, b) => a + b, 0), span = 1.02;
  let t = BEATS.typeStart;
  return gaps.map(g => (t += g / total * span));
})();

export function promptAt(t) {
  const typed = KEY_TIMES.filter(k => k <= t).length;
  const typing = t > BEATS.typeStart - 0.05 && t < KEY_TIMES.at(-1) + 0.12;
  return {
    typed,
    // Solid while the camera goes into the screen, so the prompt is never dark at the payoff.
    caret: typing || t % BEATS.end > 14.6 || (t + 1e-6) % 1 < 0.5,
    // Send: the button goes down and comes back, then the window leaves.
    press: smooth(BEATS.enter, BEATS.enter + 0.05, t) * (1 - smooth(BEATS.enter + 0.07, BEATS.enter + 0.13, t)),
    opacity: 1 - smooth(BEATS.enter + 0.12, BEATS.promptGone, t),
  };
}

export const worldAt = t => (t < BEATS.star ? 'cosmos' : t < BEATS.clouds ? 'earth' : 'city');

// ---------------------------------------------------------------- cosmos
// u = seconds since the bang.
export const expansion = u => (u <= 0 ? 0 : 34 * (1 - Math.exp(-1.6 * u)) ** 2.2);
export const growth = u => smooth(0.35, 4.4, u) * 0.94 + 0.06 * clamp((u - 0.35) / 10);

export const STAR = [-1.55, 0.02, 1.95]; // our star, in one arm of the galaxy
const FOLDS = 7.6; // the dive magnifies the galaxy e^7.6 times
export const zoomed = t => FOLDS * clamp((t - BEATS.galaxy) / (BEATS.star - BEATS.galaxy), 0, 1.2) ** 2.3;

const D2R = Math.PI / 180;
function galaxyCamera(t, aspect) {
  const u = t - BEATS.bang;
  const arc = smoother(0.5, 5.2, u), drift = Math.max(0, u - 2.5);
  const wide = Math.max(1, (1.62 / aspect) ** 0.72); // narrow frames step back, but not all the way
  const radius = mix(14, 11.4, arc) * mix(1, wide, arc) - 0.085 * drift;
  const az = (mix(-62, 11, arc) + 1.5 * drift) * D2R, el = (mix(4, 34, arc) + 0.25 * drift) * D2R;
  return {
    position: [Math.sin(az) * Math.cos(el) * radius, Math.sin(el) * radius, Math.cos(az) * Math.cos(el) * radius],
    target: [0, -0.32 * arc, 0], roll: mix(0, -16, arc) * D2R, fov: mix(45, 35, arc),
  };
}
export function cosmosCamera(t, aspect = 16 / 9) {
  const c = galaxyCamera(t, aspect), f = Math.exp(-zoomed(t)), aim = smoother(BEATS.galaxy - 0.5, BEATS.galaxy + 0.95, t);
  return {
    position: c.position.map((v, i) => STAR[i] + (v - STAR[i]) * f),
    target: c.target.map((v, i) => mix(v, STAR[i], aim)),
    roll: c.roll + 0.5 * smooth(BEATS.galaxy, BEATS.star, t) ** 2, fov: c.fov, near: 0.1, far: 1000,
  };
}

export function stateAt(t) {
  const u = t - BEATS.bang;
  return {
    u,
    a: expansion(u),
    D: growth(u),
    heat: u <= 0 ? 0 : Math.exp(-Math.max(0, u - 0.2) * 1.5),
    // The breakout outshines the camera for an instant, then the exposure recovers.
    flash: u <= 0 ? 0 : smooth(0.13, 0.27, u) * Math.exp(-Math.max(0, u - 0.28) * 14),
    // The singularity: a point that swells, then is lost in the breakout.
    spark: u <= 0 ? 0 : smooth(0, 0.1, u) * (0.08 + 3.6 * smooth(0.02, 0.28, u) ** 1.5)
      * Math.exp(-Math.max(0, u - 0.28) * 6) * (1 - smooth(0.4, 0.75, u)),
    plasma: u <= 0 ? 0 : smooth(0.05, 0.22, u) * (1 - smooth(0.85, 1.85, u)) ** 1.4,
    mist: smooth(0.6, 1.5, u) * (1 - smooth(2.7, 4.2, u)),
    web: smooth(0.24, 0.6, u) * (1 - smooth(2.6, 4.15, u)),
    form: smooth(2.3, 4.7, u),
    heroLight: smoother(2.12, 2.94, u),
    dive: smooth(BEATS.galaxy + 0.35, BEATS.galaxy + 1.1, t),
  };
}

// ---------------------------------------------------------------- Earth (radius 1)
export const lonLat = (lon, lat, r = 1) => [r * Math.cos(lat * D2R) * Math.sin(lon * D2R), r * Math.sin(lat * D2R), r * Math.cos(lat * D2R) * Math.cos(lon * D2R)];
export const NEW_YORK = lonLat(-73.97, 40.77), SUN = lonLat(-187, 12);
const altitude = curve([[8.2, 34], [8.8, 3.6], [9.3, 2.3], [9.85, 1.85], [10.4, 0.42], [11, 0.002], [11.3, 0.0004]].map(([t, h]) => [t, Math.log(h)]), true);
export function earthCamera(t, aspect = 16 / 9) {
  const go = smoother(9.35, 10.55, t), slow = (t - 8.2) * 1.3;
  const back = Math.max(1, (1.25 / aspect) ** 0.95), h = Math.exp(altitude(t)) * mix(back, 1, go);
  const dir = lonLat(mix(-103 + slow, -73.97, go), mix(27, 40.77, go)); // ends straight above New York
  return {
    position: dir.map(v => v * (1 + h)), target: NEW_YORK.map(v => v * go * 0.995),
    roll: mix(0.12, -0.35, smooth(8.2, 11, t)), fov: 40, near: 0.0001, far: 100,
  };
}

// ---------------------------------------------------------------- city and room (metres)
// The window is at the origin of the plan, facing +z over Central Park. FLOOR is the height of the room.
export const FLOOR = 34, SCREEN = { x: 0, y: FLOOR + 1.2, z: -4, w: 0.82, h: 0.46 }, CITY_FOV = 40;
// The part of the monitor that ends up filling the browser window exactly.
export function frameRect(aspect) {
  const h = Math.min(0.44, 0.785 / aspect);
  return { w: h * aspect, h };
}
export const lastDistance = aspect => frameRect(aspect).h / 2 / Math.tan(CITY_FOV / 2 * D2R);

const paths = new Map();
export function cityCamera(t, aspect = 16 / 9) {
  if (!paths.has(aspect)) {
    const end = lastDistance(aspect), w = aspect < 1 ? 1.18 : 1;
    const log = (k, moving) => curve(k.map(([a, b]) => [a, Math.log(b)]), moving), over = k => curve(k.map(([a, b]) => [Math.log(a), b]));
    paths.set(aspect, {
      d: log([[11, 2700], [11.55, 1450], [12.2, 430], [12.8, 70], [13.2, 11], [13.5, 4.6], [14, 3.05 * w], [14.7, 2.3 * w], [15.2, 1.15], [15.6, end]], true),
      // Sideways and up, as functions of the distance to the screen: over the left shoulder, then square on.
      x: over([[end, 0], [0.75, -0.1], [1.05, -0.42], [2.4, -0.64], [4.6, -0.35], [12, 0.2], [100, 12], [700, 170], [2700, 760]]),
      y: over([[end, 0], [0.75, 0.06], [1.05, 0.27], [2.4, 0.42], [4.6, 0.42], [12, 0.9], [70, 9], [430, 150], [1450, 950], [2700, 3300]]),
    });
  }
  const p = paths.get(aspect), l = p.d(t), d = Math.exp(l), far = smooth(Math.log(200), Math.log(2500), l);
  return {
    position: [SCREEN.x + p.x(l), SCREEN.y + p.y(l), SCREEN.z + d],
    target: [SCREEN.x - 130 * far, SCREEN.y + 60 * far, SCREEN.z],
    roll: 0.1 * far, fov: CITY_FOV, distance: d,
    near: clamp((d - 5) * 0.1, 0.03, 20), far: 9000,
  };
}
// What the lens is focused on: the person, then the screen.
export const focusAt = (t, d) => mix(Math.max(d - 1.02, 0.3), d, smooth(14.25, 14.9, t));

export const cameraAt = (t, aspect) => ({ cosmos: cosmosCamera, earth: earthCamera, city: cityCamera })[worldAt(t)](t, aspect);

// ---------------------------------------------------------------- what the lens sees between worlds
export function veilAt(t) {
  const s = BEATS.star, c = BEATS.clouds;
  // The star: grows out of the galaxy, fills the lens, then slides out of frame and leaves us in the solar system.
  const past = clamp((t - s) / 0.75);
  const size = t < s ? 0.00055 * Math.exp(zoomed(t)) * smooth(BEATS.galaxy + 0.3, BEATS.galaxy + 0.9, t) : 0.95 * Math.exp(-past * 4.6) * (1 - smooth(0.75, 1, past));
  return {
    sun: [t < s ? 0 : -1.55 * past ** 1.25, t < s ? 0 : 0.25 * past, size],
    cloud: smooth(c - 0.5, c - 0.06, t) * (1 - smooth(c + 0.1, c + 0.8, t)),
    cloudPhase: (t - c) * 1.5,
  };
}
// How far the page's own prompt has taken over from the prompt drawn on the 3D monitor.
export const domAt = t => smooth(BEATS.screen - 0.17, BEATS.screen - 0.02, t);
