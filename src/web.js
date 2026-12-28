import {
  attribute, positionGeometry, vec3, vec4, float, length, clamp, mix, pow, smoothstep, step, dot, exp, varying, texture3D,
} from 'three/tsl';
import { U } from './uniforms.js';
import { orbit } from './gas.js';
import { rng } from './random.js';
import { additive, blackbody, instanced, mesh, spot, streak, toPx } from './particles.js';

const clampN = (x, a, b) => Math.min(b, Math.max(a, x));

// Matter. Positions follow the Zel'dovich approximation, x = a (q + D psi(q)): the same first-order
// physics that folds a nearly uniform early universe into sheets, filaments and clusters.
export function cosmicWeb(count, noise) {
  const random = rng(2026), N = 52, modes = 190;
  const grid = new Float32Array(N ** 3 * 4);
  const ks = Array.from({ length: modes }, () => {
    const d = random.dir(), k = 5 * 6 ** random();
    return { d, k: d.map(x => x * k), size: k, phase: random() * 6.2832, amp: random.normal() * k ** -0.75 };
  });
  let rms = 0;
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) {
    const X = x / (N - 1) * 2.1 - 1.05, Y = y / (N - 1) * 2.1 - 1.05, Zz = z / (N - 1) * 2.1 - 1.05;
    for (const m of ks) {
      const ph = X * m.k[0] + Y * m.k[1] + Zz * m.k[2] + m.phase, s = Math.sin(ph) * m.amp;
      grid[o] += m.d[0] * s; grid[o + 1] += m.d[1] * s; grid[o + 2] += m.d[2] * s;
      grid[o + 3] -= Math.cos(ph) * m.amp * m.size; // minus divergence: above 0 where matter gathers
    }
    rms += grid[o + 3] ** 2;
  }
  rms = Math.sqrt(rms / N ** 3);
  const gain = 1.75 / rms;
  const sample = (q, out) => {
    const f = q.map(v => clampN((v + 1.05) / 2.1 * (N - 1), 0, N - 1.001)), i = f.map(Math.floor), s = f.map((v, k) => v - i[k]);
    out.fill(0);
    for (let c = 0; c < 8; c++) {
      const bx = c & 1, by = (c >> 1) & 1, bz = c >> 2;
      const w = (bx ? s[0] : 1 - s[0]) * (by ? s[1] : 1 - s[1]) * (bz ? s[2] : 1 - s[2]);
      const o = 4 * (i[0] + bx + N * (i[1] + by + N * (i[2] + bz)));
      for (let k = 0; k < 4; k++) out[k] += w * grid[o + k] * (k < 3 ? gain : 1 / rms);
    }
  };
  const Q = new Float32Array(count * 4), P = new Float32Array(count * 4), tmp = [0, 0, 0, 0], peaks = [];
  for (let i = 0; i < count; i++) {
    const r = Math.cbrt(random()), q = random.dir().map(x => x * r);
    sample(q, tmp);
    Q.set([...q, random()], i * 4);
    P.set(tmp, i * 4);
    if (tmp[3] > 1.5 && r > 0.1) peaks.push([...q, ...tmp]);
  }
  peaks.sort((x, y) => y[6] - x[6]);

  const q = attribute('aQ', 'vec4'), psi = attribute('aP', 'vec4');
  const h = q.w, den = psi.w;
  // The first instant is lopsided: denser patches lag, thinner ones race ahead, then the flow evens out.
  const race = mix(float(0.8).sub(den.mul(0.13)).add(h.mul(h).mul(0.3)), 1, smoothstep(0.3, 1.6, U.u));
  const at = (a, D) => q.xyz.mul(race).add(psi.xyz.mul(D)).mul(a);
  const hot = blackbody(clamp(U.heat.mul(1.1).add(h.mul(0.14)).add(den.mul(0.05)).sub(length(q.xyz).mul(0.42)).add(0.02), 0, 1));
  const dense = smoothstep(0.1, 2.3, den);
  const cold = mix(vec3(0.12, 0.3, 0.61), vec3(1, 0.64, 0.33), dense).mul(dense.mul(0.12).add(0.007));
  const lum = pow(h, 12).mul(7).add(0.22);
  const cool = smoothstep(0.86, 1.55, U.u);
  const now = at(U.a, U.D), prev = at(U.aPrev, U.DPrev);
  // Matter around the main galaxy is used up as it lights, so nothing litters the disc.
  const spent = mix(1, smoothstep(4.5, 11, length(now)), smoothstep(0.1, 0.95, U.heroLight));
  // Fewer particles on phones, each a bit brighter, so the filaments keep their weight.
  const lift = (700_000 / count) ** 0.8;
  // Ejecta are clumped along the denser streams, never an even fringe.
  const clump = smoothstep(0.7, 2.1, den).mul(pow(h, 3).mul(1.6).add(0.2)).toVar();
  const early = step(0.12, clump), on = mix(early, 1, smoothstep(0.8, 1.2, U.u));
  const embers = smoothstep(1.17, 1.88, U.u).oneMinus();
  const light = mix(hot.mul(clump).mul(0.5), cold.mul(lift), cool).mul(lum).mul(U.web).mul(spent).mul(on).mul(embers);
  const s = streak(now, prev, mix(float(0.011), float(0.036), h.mul(h)), 0.85, mix(1.25, 2, cool), light, on.mul(embers));
  const matter = mesh(instanced(count, { aQ: Q, aP: P }), additive(s.clip, vec4(s.light.mul(spot(s.shape)), 1)), 1);
  // Faint, more distant sheets behind the main junction.
  const n = Math.floor(count / 14);
  const haze = mix(vec3(0.1, 0.22, 0.56), vec3(1, 0.5, 0.24), smoothstep(1.3, 2.8, den)).mul(smoothstep(0.5, 2.1, den));
  const g = streak(now, prev, h.mul(0.6).add(0.4), 1, 70, haze.mul(cool).mul(U.web).mul(spent).mul(0.005 * lift), cool);
  const gas = mesh(instanced(n, { aQ: Q.slice(0, n * 4), aP: P.slice(0, n * 4) }), additive(g.clip, vec4(g.light.mul(spot(g.shape)), 1)), 1);
  return { layer: [matter, gas, junction(count, noise)], peaks };
}

// Correlated offsets along each stream. Large folds shared, smaller folds per fibre.
function turbulence(random, falloff) {
  const bands = Array.from({ length: 8 }, (_, i) => Float32Array.from({ length: (2 << i) + 1 }, () => random.normal() * falloff ** i));
  return t => {
    let total = 0;
    for (const band of bands) {
      const x = t * (band.length - 1), j = Math.floor(x), f = x - j;
      total += band[j] + (band[j + 1] - band[j]) * f * f * (3 - 2 * f);
    }
    return total;
  };
}

function junction(count, noise) {
  const random = rng(183), scatter = rng(2718), A = [], B = [], C = [];
  // The origin is the basin that becomes the disc. Positive depth is nearer.
  const nodes = [
    [0, 0, 0], [-4.85, -1.1, 2.3], [3, 2.28, -2.8], [-6.8, 2.6, -4], [6.4, -2, 1.6],
    [-11, -0.3, 2], [2.4, -5.8, -4.4], [-3.8, 5.5, -2.1], [11, 3.5, 2.2], [3, 8, 0.4],
    [-8, -7, 3], [12, -6, -3], [-12, 6, -2], [-1, -10, 0], [8, 0, 5], [1.7, 0, -8],
  ];
  const links = [
    [0, 1, 1], [0, 2, 1.1], [0, 6, 0.38], [0, 7, 0.47], [1, 3, 0.47], [1, 5, 0.7], [1, 10, 0.62],
    [2, 4, 0.42], [2, 9, 0.55], [2, 8, 0.89], [3, 7, 0.41], [3, 12, 0.91], [4, 6, 0.35], [4, 11, 0.69],
    [5, 12, 0.46], [6, 13, 0.43], [6, 10, 0.17], [7, 9, 0.2], [14, 4, 0.09], [14, 8, 0.14],
    [3, 15, 0.21], [15, 6, 0.14], [15, 2, 0.18], [15, 11, 0.14], [1, 6, 0.16],
  ];
  const strands = count > 300000 ? 23 : 10;
  for (const [from, to, power] of links) {
    const a = nodes[from], b = nodes[to], span = Math.hypot(...a.map((v, i) => b[i] - v));
    const fold = a.map(() => turbulence(random, 0.42)), density = turbulence(random, 0.71);
    for (let j = 0; j < strands; j++) {
      const drift = a.map(() => turbulence(random, 0.6)), fine = turbulence(random, 0.8);
      const spread = a.map(() => turbulence(random, 0.55));
      const large = j % 5 === 0, width = 0.044 + 0.45 * random() ** 2;
      const samples = Math.ceil(span * (large ? 13 : 76));
      for (let i = 0; i < samples; i++) {
        const t = (i + 0.5) / samples, w = Math.sin(t * Math.PI);
        const knot = (1 - w) ** 4, peak = from === 0 ? Math.exp(-t * 10) : 0;
        const d = density(t) * 0.62 + fine(t) * 0.7 + knot * 0.1 + peak;
        const sigma = (0.012 + width * 0.2) * scatter.range(0.35, 1.3) * (1 + 2.2 * scatter() ** 6);
        const [x, y, z] = a.map((v, k) => v + (b[k] - v) * t + fold[k](t) * span * 0.082 * w
          + drift[k](t) * width * (0.5 + w * 0.66) + scatter.normal() * sigma);
        const size = large ? 0.4 : 0.034 + 0.049 * scatter() ** 2;
        const flux = Math.exp(clampN(d, -2.4, 2.1)) * power * (large ? 0.034 : 0.015) * 13 / strands;
        const fleck = random(), diffusion = random();
        if (large && fleck > 0.48) continue;
        A.push(x, z * 0.7 - y * 0.71, y * 0.7 + z * 0.71, size);
        B.push(flux / (1 + width * 6), d + knot * 0.6 - width * 1.5, fleck, large ? 1 : 0);
        C.push(...spread.map(f => f(t) * 0.65 + scatter.normal() * 0.1), diffusion);
      }
    }
  }
  const a = attribute('aStream', 'vec4'), b = attribute('aFlux', 'vec4'), c = attribute('aSpread', 'vec4');
  const gather = smoothstep(0.91, 2.09, U.u);
  const p = a.xyz.add(c.xyz.mul(gather.oneMinus().mul(0.45).add(0.17)));
  const r = length(p), pos = orbit(p);
  const v = U.view.mul(vec4(pos, 1)).xyz, z = v.z.negate();
  const lightUp = smoothstep(0.85, 1.32, U.u).mul(U.web).mul(smoothstep(2, 6, z));
  const spent = mix(1, smoothstep(-1.7, 0.7, length(pos).sub(U.form.mul(4.6))), U.heroLight);
  const plasma = mix(vec3(0.18, 0.38, 0.74), vec3(1.08, 0.45, 0.25), smoothstep(-0.45, 2.2, b.y.sub(b.w.mul(0.65))));
  const color = mix(vec3(1.35, 0.5, 0.15), plasma, smoothstep(1, 1.75, U.u));
  const focus = mix(1, 0.25, smoothstep(0, 6, r)).mul(smoothstep(1, 8, r).mul(U.heroLight).mul(0.8).oneMinus());
  const spark = pow(b.z, 140).mul(b.w.oneMinus()).mul(mix(0.55, 1, smoothstep(0, 0.02, b.x)));
  const flux = b.x.div(b.x.mul(42).mul(smoothstep(5, 8, r)).add(1));
  const light = varying(color.mul(flux).mul(lightUp).mul(spent).mul(focus).mul(spark.mul(75).add(0.78)));
  const radius = clamp(a.w.mul(U.proj.y).mul(U.res.y).div(clamp(z, 2, 100).mul(2)), 1, 72);
  const ok = step(0.0001, lightUp.mul(spent));
  const xy = toPx(v).add(positionGeometry.xy.mul(radius)).div(U.res).mul(2);
  const clip = vec4(xy.mul(ok), 0.5, 1), uv = varying(positionGeometry.xy);
  // Intersect a turbulent density field in material space, not screen space.
  const offset = U.camRight.mul(positionGeometry.x).add(U.camUp.mul(positionGeometry.y)).mul(a.w);
  const cell = varying(a.xyz.add(offset).mul(1.45));
  const n = texture3D(noise, cell).level(0);
  const density = smoothstep(0.19, 0.92, n.g.mul(0.54).add(n.b.mul(0.72)));
  const pin = varying(spark.mul(lightUp).mul(spent).mul(focus).mul(vec3(1.6, 1.35, 1.18)));
  const d = dot(uv, uv);
  const col = light.mul(exp(d.mul(-4.9))).mul(density.mul(density).mul(2.24).add(0.11)).add(pin.mul(exp(d.mul(-24))));
  const attrs = { aStream: new Float32Array(A), aFlux: new Float32Array(B), aSpread: new Float32Array(C) };
  return mesh(instanced(A.length / 4, attrs), additive(clip, vec4(col, 1)), 1);
}
