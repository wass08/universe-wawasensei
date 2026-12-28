// Manhattan from NYC Open Data -> public/city. Metres, y up, looking down -z = flying south over Central Park.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { ShapeUtils, Vector2 } from 'three';

const root = new URL('../', import.meta.url).pathname, src = f => JSON.parse(readFileSync(`${root}assets-src/${f}.json`));
const HERO = JSON.parse(readFileSync(`${root}src/hero.json`)); // the lot our own building stands on
const LAT = 40.76607, LON = -73.97790, TILT = 28.95 * Math.PI / 180, FT = 0.3048;
const cs = Math.cos(TILT), sn = Math.sin(TILT);
// x = across the avenues towards the west, z = along the avenues towards uptown.
export const local = ([lon, lat]) => {
  const e = (lon - LON) * 111320 * Math.cos(LAT * Math.PI / 180), n = (lat - LAT) * 111050;
  return [-(e * cs - n * sn) - HERO.x, e * sn + n * cs - HERO.z]; // our window is the origin
};

function simplify(ring, tol) {
  const p = ring.slice(0, -1);
  for (let again = true; again && p.length > 4;) {
    again = false;
    for (let i = 0; i < p.length && p.length > 4; i++) {
      const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length];
      const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1e-6;
      if (Math.abs((b[0] - a[0]) * dz - (b[1] - a[1]) * dx) / l < tol) { p.splice(i, 1); again = true; i--; }
    }
  }
  return p;
}

const seen = new Set(), list = [];
for (const f of ['buildings_core', 'buildings_far']) for (const b of src(f)) {
  const H = Number(b.height_roof) * FT;
  if (!(H > 4)) continue;
  for (const poly of b.the_geom.coordinates) {
    const ring = poly[0].map(local), cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
    const key = `${Math.round(cx)},${Math.round(cz)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const d = Math.hypot(cx, cz);
    const p = simplify(ring, d < 500 ? 0.5 : d < 1500 ? 1.2 : 2.5);
    if (process.argv[2] === 'list' && Math.abs(cx) < 170 && cz < 45 && cz > -75)
      console.log(cx.toFixed(0), cz.toFixed(0), 'H', H.toFixed(0), 'x', Math.min(...p.map(q => q[0])).toFixed(1), Math.max(...p.map(q => q[0])).toFixed(1), 'z', Math.min(...p.map(q => q[1])).toFixed(1), Math.max(...p.map(q => q[1])).toFixed(1));
    if (cx > HERO.x0 && cx < HERO.x1 && cz > HERO.z0 && cz < HERO.z1) continue;
    list.push({ p, H, d });
  }
}
if (process.argv[2] === 'list') process.exit();
list.sort((a, b) => a.d / (a.H + 20) - b.d / (b.H + 20)); // the most visible first, so phones can draw fewer

const V = [], I = [], q = v => Math.max(-32767, Math.min(32767, Math.round(v * 8)));
list.forEach(({ p, H }, id) => {
  const area = p.reduce((a, v, i) => { const w = p[(i + 1) % p.length]; return a + v[0] * w[1] - w[0] * v[1]; }, 0);
  if (area < 0) p.reverse();
  const seed = (id * 7919) % 32749;
  let u = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
    const nx = (b[1] - a[1]) / l * 32767, nz = -(b[0] - a[0]) / l * 32767, o = V.length / 8;
    for (const [v, y, k] of [[a, 0, 0], [b, 0, l], [b, H, l], [a, H, 0]]) V.push(q(v[0]), q(y), q(v[1]), Math.round((u + k) * 8) % 32000, q(H), seed, Math.round(nx), Math.round(nz));
    I.push(o, o + 2, o + 1, o, o + 3, o + 2);
    u = Math.ceil((u + l) / 3) * 3;
  });
  const o = V.length / 8;
  for (const v of p) V.push(q(v[0]), q(H), q(v[1]), 0, q(H), seed, 0, 0);
  for (const [a, b, c] of ShapeUtils.triangulateShape(p.map(v => new Vector2(...v)), [])) I.push(o + a, o + c, o + b);
});
writeFileSync(`${root}public/city/buildings.bin`, Buffer.concat([Buffer.from(new Uint32Array([V.length / 8, I.length]).buffer), Buffer.from(new Int16Array(V).buffer), Buffer.from(new Uint32Array(I).buffer)]));

// Streets: segments for lamps and cars, and a light map of what the lamps do to the ground.
const segs = [], N = 2048, SPAN = 6000, map = new Float32Array(N * N);
for (const s of src('streets')) {
  const w = Math.max(4, Number(s.streetwidth || 24) * FT), type = Number(s.rw_type || 1);
  if ([7, 10, 14].includes(type)) continue; // boardwalks, alleys, ferries
  for (const line of s.the_geom.coordinates) for (let i = 1; i < line.length; i++) {
    const a = local(line[i - 1]), b = local(line[i]);
    segs.push(...a, ...b, w, type);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l / 2);
    const park = a[1] > 40 && a[1] < 4000 && a[0] > -400 && a[0] < 410;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      const px = (x / SPAN + 0.5) * N, pz = (z / SPAN + 0.5) * N, R = Math.ceil((w / 2 + 10) / SPAN * N) + 1;
      const pool = 0.55 + 0.45 * Math.cos((x + z) / 14 * Math.PI);
      for (let j = -R; j <= R; j++) for (let m = -R; m <= R; m++) {
        const X = Math.floor(px) + m, Z = Math.floor(pz) + j;
        if (X < 0 || Z < 0 || X >= N || Z >= N) continue;
        const dist = Math.hypot(X + 0.5 - px, Z + 0.5 - pz) * SPAN / N;
        const v = Math.exp(-((dist / (w * 0.55 + 1)) ** 2)) * (park ? 0.22 : Math.min(1, 0.35 + w / 26)) * pool;
        if (v > map[Z * N + X]) map[Z * N + X] = v;
      }
    }
  }
}
writeFileSync(`${root}public/city/streets.bin`, Buffer.from(new Float32Array(segs).buffer));
writeFileSync(`${root}assets-src/glow.raw`, Buffer.from(Uint8Array.from(map, v => Math.min(255, v * 255))));
const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${N}x${N}`, '-i', `${root}assets-src/glow.raw`, '-q:v', '3', `${root}public/city/streetlight.jpg`], { stdio: 'inherit' });
console.log({ buildings: list.length, vertices: V.length / 8, triangles: I.length / 3, segments: segs.length / 6, jpg: r.status });
