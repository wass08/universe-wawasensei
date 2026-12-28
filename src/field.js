import { attribute, positionGeometry, vec2, vec3, vec4, float, exp, length, max, mix, smoothstep, step, texture, varying, cos, sin, sqrt } from 'three/tsl';
import { U } from './uniforms.js';
import { rng } from './random.js';
import { additive, instanced, mesh, toPx } from './particles.js';

const cull = (clip, ok) => clip.mul(ok).add(vec4(0, 0, -5, 0).mul(float(1).sub(ok)));

// Galaxies that light up where the web is densest.
export function nodeGalaxies(peaks, maps, perMap) {
  const random = rng(11), chosen = [];
  for (const p of peaks) {
    if (chosen.length >= perMap * maps.length) break;
    if (chosen.every(c => Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) > 0.05)) chosen.push(p);
  }
  return maps.map((map, k) => {
    const mine = chosen.filter((_, i) => i % maps.length === k), n = mine.length;
    const Q = new Float32Array(n * 4), P = new Float32Array(n * 4), X = new Float32Array(n * 4), Y = new Float32Array(n * 4);
    mine.forEach((p, i) => {
      const x = random.dir(), t = random.dir(), d = x[0] * t[0] + x[1] * t[1] + x[2] * t[2];
      const y = t.map((v, j) => v - d * x[j]), l = Math.hypot(...y);
      Q.set([p[0], p[1], p[2], 0.35 + 1.15 * random() ** 3], i * 4);
      P.set([p[3], p[4], p[5], random.range(1.9, 4.3)], i * 4);
      X.set([...x, random()], i * 4);
      Y.set([...y.map(v => v / l), random.range(0.35, 1.1)], i * 4);
    });
    const q = attribute('aQ', 'vec4'), psi = attribute('aP', 'vec4'), ax = attribute('aX', 'vec4'), ay = attribute('aY', 'vec4');
    const c = positionGeometry.xy;
    const lit = smoothstep(psi.w, psi.w.add(1.1), U.u).mul(0.26);
    const center = q.xyz.add(psi.xyz.mul(U.D)).mul(U.a);
    const size = q.w.mul(0.23).mul(smoothstep(9, 27, length(center.sub(U.camPos))));
    const spin = float(1).sub(lit).mul(2.2).add(U.u.mul(0.05)), cs = cos(spin), sn = sin(spin);
    const e = vec2(c.x.mul(cs).sub(c.y.mul(sn)), c.x.mul(sn).add(c.y.mul(cs)));
    // Keep the middle of the frame for the main galaxy: nothing sits on top of it.
    const clear = smoothstep(6.5, 10, length(center)).mul(smoothstep(4, 9, length(center.sub(U.camPos))));
    const v = U.view.mul(vec4(center.add(ax.xyz.mul(e.x).add(ay.xyz.mul(e.y)).mul(size)), 1)).xyz;
    const clip = cull(vec4(toPx(v).div(U.res).mul(2), 0.5, 1), step(0.3, v.z.negate()));
    const tint = mix(vec3(1.15, 0.84, 0.62), vec3(0.8, 0.95, 1.2), ax.w).mul(ay.w).mul(lit).mul(clear);
    const col = texture(map, varying(c.mul(0.5).add(0.5))).rgb.mul(varying(tint)).mul(0.9);
    return mesh(instanced(n, { aQ: Q, aP: P, aX: X, aY: Y }), additive(clip, vec4(col, 1)), 2);
  });
}

// The deep field: thousands of far galaxies, a few pixels each.
export function deepField(count) {
  const random = rng(5), A = new Float32Array(count * 4), B = new Float32Array(count * 4), C = new Float32Array(count * 4);
  const palette = [[1, 0.62, 0.36], [1, 0.8, 0.6], [0.95, 0.95, 1], [0.6, 0.75, 1], [1, 0.4, 0.22]];
  for (let i = 0; i < count; i++) {
    const big = random() ** 19, c = palette[Math.floor(random() * 5)], flux = 0.052 + 0.62 * random() ** 6 + big * 0.34;
    A.set([...random.dir(), 1.37 + 1.39 * random() ** 3 + big * 6.7], i * 4);
    B.set([...c.map(v => v * flux), random.range(1.5, 4.6)], i * 4);
    C.set([random() * 6.2832, random.range(0.22, 1), 0, 0], i * 4);
  }
  const a = attribute('aA', 'vec4'), b = attribute('aB', 'vec4'), k = attribute('aC', 'vec4'), c = positionGeometry.xy;
  const v = U.view.mul(vec4(a.xyz.mul(400).add(U.camPos), 1)).xyz;
  const px = a.w.mul(U.res.y.div(1080)).mul(1.7);
  const e = c.mul(vec2(1, k.y)).mul(px), cs = cos(k.x), sn = sin(k.x);
  const at = toPx(v).add(vec2(e.x.mul(cs).sub(e.y.mul(sn)), e.x.mul(sn).add(e.y.mul(cs))));
  const clip = cull(vec4(at.div(U.res).mul(2), 0.5, 1), step(0.3, v.z.negate()));
  const s = varying(c), light = varying(b.rgb.mul(smoothstep(b.w, b.w.add(0.9), U.u)));
  const r = length(s), shape = max(exp(sqrt(r.add(0.002)).mul(-3.6)).sub(0.0275), 0).mul(2.4).mul(smoothstep(0.8, 1, r).oneMinus());
  return mesh(instanced(count, { aA: A, aB: B, aC: C }), additive(clip, vec4(light.mul(shape), 1)), 0);
}
