// Sculpts the person at the desk as a signed distance field and meshes it (surface nets) -> public/room/person.bin
// Metres, seated on the origin, facing -z. node scripts/bake-person.mjs
import { writeFileSync } from 'node:fs';

const V = (x, y, z) => [x, y, z], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = a => Math.hypot(a[0], a[1], a[2]);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, s) => a + (b - a) * s;
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const ellipsoid = (p, c, r) => {
  const q = sub(p, c), k0 = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]), k1 = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2);
  return k0 * (k0 - 1) / Math.max(k1, 1e-9);
};
const cone = (p, a, b, ra, rb) => {
  const pa = sub(p, a), ba = sub(b, a), h = clamp((pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / (ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2), 0, 1);
  return Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - mix(ra, rb, h);
};
const box = (p, c, b, r) => {
  const q = [Math.abs(p[0] - c[0]) - b[0] + r, Math.abs(p[1] - c[1]) - b[1] + r, Math.abs(p[2] - c[2]) - b[2] + r];
  return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(Math.max(q[0], q[1], q[2]), 0) - r;
};
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y, z) => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k);
  const c = (a, b, d) => hash(i + a, j + b, k + d);
  return mix(mix(mix(c(0, 0, 0), c(1, 0, 0), u), mix(c(0, 1, 0), c(1, 1, 0), u), v), mix(mix(c(0, 0, 1), c(1, 0, 1), u), mix(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
};

// A slight turn and tilt of the head towards the screen, as people sit.
const HEAD = V(0.008, 1.258, -0.1);
const toHead = p => {
  const q = sub(p, HEAD), a = 0.1, b = 0.16;
  const x = q[0] * Math.cos(a) - q[1] * Math.sin(a), y = q[0] * Math.sin(a) + q[1] * Math.cos(a);
  return [x, y * Math.cos(b) - q[2] * Math.sin(b), y * Math.sin(b) + q[2] * Math.cos(b)];
};

// 0 hoodie, 1 skin, 2 hair, 3 headphones, 4 trousers, 5 shoes, 6 headphone pads
export function person(p) {
  const s = [Math.abs(p[0]), p[1], p[2]], side = p[0] < 0 ? -1 : 1, h = toHead(p), hs = [Math.abs(h[0]), h[1], h[2]];
  let body = ellipsoid(p, V(0, 0.6, 0.01), [0.185, 0.15, 0.145]);
  body = smin(body, ellipsoid(p, V(0, 0.76, 0.012), [0.19, 0.18, 0.138]), 0.1);
  body = smin(body, ellipsoid(p, V(0, 0.93, -0.012), [0.2, 0.17, 0.138]), 0.1);
  body = smin(body, cone(s, V(0.045, 1.075, -0.02), V(0.168, 1.032, -0.03), 0.052, 0.066), 0.075); // trapezius to shoulder
  // Arms reach for the keyboard; the right elbow sits a little wider.
  const wide = side > 0 ? 0.018 : 0, S = V(0.178, 1.0, -0.035), E = V(0.262 + wide, 0.80, -0.2), W = V(0.135 + wide * 0.4, 0.782, -0.5);
  let sleeve = smin(cone(s, S, E, 0.066, 0.058), cone(s, E, W, 0.058, 0.043), 0.06);
  body = smin(body, sleeve, 0.085);
  // Cloth: long diagonal pulls from the shoulders, bunching at the waist and elbows.
  const pull = Math.sin((s[0] * 0.9 + p[1] * 0.75) * 58 + noise(p[0] * 7, p[1] * 7, p[2] * 7) * 3.2) * 0.0028 * clamp((1.02 - p[1]) * 5, 0, 1);
  const bunch = Math.sin(p[1] * 128 + noise(p[0] * 11, p[1] * 5, p[2] * 11) * 4) * 0.0042 * Math.exp(-(((p[1] - 0.61) / 0.075) ** 2));
  const elbow = Math.sin(p[2] * 135 + noise(p[0] * 16, p[1] * 16, 3) * 3) * 0.003 * Math.exp(-(((p[2] + 0.24) / 0.09) ** 2)) * clamp((s[0] - 0.2) * 20, 0, 1);
  body += pull + bunch + elbow + noise(p[0] * 15, p[1] * 12, p[2] * 15) * 0.004 + noise(p[0] * 34, p[1] * 30, p[2] * 34) * 0.0012;
  // The hood, folded down behind the neck.
  const r = Math.hypot(p[0] / 1.22, (p[2] - 0.0) / 1.0), roll = Math.hypot(r - 0.088, (p[1] - 1.122 + (p[2]) * 0.3) * 0.74) - 0.047;
  let hood = smin(roll + noise(p[0] * 19, p[1] * 19, p[2] * 19) * 0.004, ellipsoid(p, V(0.004, 1.045, 0.092), [0.122, 0.1, 0.05]), 0.045);
  hood += Math.sin(Math.abs(p[0]) * 62 + p[1] * 40 + noise(p[0] * 9, p[1] * 9, 1) * 2.5) * 0.0022;
  body = smin(body, hood, 0.034);
  let best = body, id = 0;
  const take = (d, k) => { if (d < best) { best = d; id = k; } };

  let skin = cone(p, V(0, 1.06, -0.03), V(0.004, 1.2, -0.065), 0.056, 0.053);
  skin = smin(skin, ellipsoid(h, V(0, 0.022, 0.004), [0.076, 0.094, 0.094]), 0.03);
  skin = smin(skin, ellipsoid(h, V(0, -0.055, -0.035), [0.056, 0.062, 0.062]), 0.04);
  skin = smin(skin, ellipsoid(hs, V(0.079, -0.004, 0.008), [0.011, 0.03, 0.018]), 0.008);
  const hand = smin(cone(s, W, V(0.12, 0.778, -0.585), 0.024, 0.03), cone(s, V(0.12, 0.778, -0.585), V(0.095, 0.77, -0.655), 0.027, 0.013), 0.02);
  take(Math.min(skin, hand), 1);

  // Hair: short at the neck, fuller and uneven on top.
  const lock = noise(h[0] * 24, h[1] * 9, h[2] * 24) * 0.007 + noise(h[0] * 62, h[1] * 20, h[2] * 62) * 0.0032;
  let hair = smin(ellipsoid(h, V(0, 0.034, 0.012), [0.085, 0.1, 0.1]), ellipsoid(h, V(0.012, 0.088, -0.022), [0.074, 0.052, 0.084]), 0.04) + lock;
  const nape = -(h[1] + 0.052 + Math.max(0, -h[2]) * 0.62 + noise(h[0] * 55, 2, h[2] * 55) * 0.006); // cut line, rising towards the face
  hair = Math.max(hair, nape);
  take(hair, 2);

  const band = Math.max(Math.abs(Math.hypot(h[0], h[1] - 0.008) - 0.121) - 0.0065, Math.abs(h[2] - 0.0) - 0.0145, -(h[1] - 0.01));
  const cup = Math.max(Math.hypot((h[1] + 0.004) / 1.12, h[2] - 0.004) - 0.039, Math.abs(hs[0] - 0.107) - 0.0125) - 0.005;
  const pad = Math.max(Math.abs(Math.hypot((h[1] + 0.004) / 1.12, h[2] - 0.004) - 0.029), Math.abs(hs[0] - 0.09)) - 0.0115;
  take(Math.min(band - 0.0015, cup), 3);
  take(pad, 6);

  let leg = smin(cone(s, V(0.09, 0.555, -0.02), V(0.135, 0.545, -0.44), 0.092, 0.066), cone(s, V(0.135, 0.545, -0.44), V(0.14, 0.12, -0.4), 0.064, 0.05), 0.05);
  leg += noise(p[0] * 14, p[1] * 14, p[2] * 14) * 0.004;
  take(leg, 4);
  take(smin(ellipsoid(s, V(0.143, 0.055, -0.45), [0.047, 0.05, 0.12]), box(s, V(0.143, 0.018, -0.45), [0.048, 0.018, 0.128], 0.014), 0.02), 5);
  return [best, id];
}

const STEP = 0.0052, C = 6, min = [-0.36, -0.01, -0.7], n = [0.72, 1.45, 0.98].map(v => Math.ceil(v / STEP / C) * C);
const at = (i, j, k) => [min[0] + i * STEP, min[1] + j * STEP, min[2] + k * STEP];
const NX = n[0] + 1, NY = n[1] + 1, NZ = n[2] + 1, grid = new Float32Array(NX * NY * NZ).fill(1), idx = (i, j, k) => i + NX * (j + NY * k);
let evals = 0;
for (let k = 0; k < n[2]; k += C) for (let j = 0; j < n[1]; j += C) for (let i = 0; i < n[0]; i += C) {
  const d = person(at(i + C / 2, j + C / 2, k + C / 2))[0];
  const near = Math.abs(d) < STEP * C * 1.25;
  for (let c = 0; c <= C; c++) for (let b = 0; b <= C; b++) for (let a = 0; a <= C; a++) {
    const o = idx(i + a, j + b, k + c);
    if (near) { grid[o] = person(at(i + a, j + b, k + c))[0]; evals++; } else if (grid[o] === 1) grid[o] = d;
  }
}
const cell = new Int32Array(NX * NY * NZ).fill(-1), P = [], I = [];
for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
  const v = []; let mask = 0;
  for (let c = 0; c < 8; c++) { v[c] = grid[idx(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; if (v[c] < 0) mask |= 1 << c; }
  if (mask === 0 || mask === 255) continue;
  let x = 0, y = 0, z = 0, m = 0;
  for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) {
    if ((v[a] < 0) === (v[b] < 0)) continue;
    const s = v[a] / (v[a] - v[b]);
    x += mix(a & 1, b & 1, s); y += mix((a >> 1) & 1, (b >> 1) & 1, s); z += mix(a >> 2, b >> 2, s); m++;
  }
  cell[idx(i, j, k)] = P.length / 3;
  P.push(...at(i + x / m, j + y / m, k + z / m));
}
for (let k = 1; k < n[2]; k++) for (let j = 1; j < n[1]; j++) for (let i = 1; i < n[0]; i++) {
  const a = grid[idx(i, j, k)] < 0;
  const quad = (p, q, r, s, flip) => { if (Math.min(p, q, r, s) < 0) return; flip ? I.push(p, q, r, p, r, s) : I.push(p, r, q, p, s, r); };
  if (a !== grid[idx(i + 1, j, k)] < 0) quad(cell[idx(i, j - 1, k - 1)], cell[idx(i, j, k - 1)], cell[idx(i, j, k)], cell[idx(i, j - 1, k)], a);
  if (a !== grid[idx(i, j + 1, k)] < 0) quad(cell[idx(i - 1, j, k - 1)], cell[idx(i - 1, j, k)], cell[idx(i, j, k)], cell[idx(i, j, k - 1)], a);
  if (a !== grid[idx(i, j, k + 1)] < 0) quad(cell[idx(i - 1, j - 1, k)], cell[idx(i, j - 1, k)], cell[idx(i, j, k)], cell[idx(i - 1, j, k)], a);
}
const count = P.length / 3, pos = new Float32Array(P), nor = new Int8Array(count * 4), e = 0.0022;
for (let i = 0; i < count; i++) {
  const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const g = [0, 1, 2].map(a => { const u = [...p], w = [...p]; u[a] += e; w[a] -= e; return person(u)[0] - person(w)[0]; }), l = len(g) || 1;
  // Occlusion: how much closer the surface stays than it would in the open.
  let ao = 0;
  for (const h of [0.02, 0.05, 0.1]) ao += clamp((h - person(p.map((v, a) => v + g[a] / l * h))[0]) / h, 0, 1) / 3;
  nor.set([...g.map(v => Math.round(v / l * 127))], i * 4);
  nor[i * 4 + 3] = person(p)[1] * 16 + Math.round(ao * 15);
}
writeFileSync(new URL('../public/room/person.bin', import.meta.url), Buffer.concat([Buffer.from(new Uint32Array([count, I.length]).buffer), Buffer.from(pos.buffer), Buffer.from(nor.buffer), Buffer.from(new Uint32Array(I).buffer)]));
console.log({ vertices: count, triangles: I.length / 3, evals });
