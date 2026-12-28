import { attribute, positionGeometry, vec3, vec4, float, exp, dot, mix, pow, smoothstep, varying, texture3D } from 'three/tsl';
import { U } from './uniforms.js';
import { rng } from './random.js';
import { additive, instanced, mesh, spot, streak, toPx } from './particles.js';
import { STAR } from './timeline.js';

// Stars and gas around our star, spread evenly over every scale from a whole arm to a few light years.
// Whatever the zoom, some of them are always streaming past the lens.
export function diveField(count, noise) {
  const random = rng(77), A = new Float32Array(count * 4), B = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const r = 4.2 * Math.exp(-8.6 * random()), d = random.dir(), flat = Math.min(1, 0.18 + 0.12 / r);
    A.set([STAR[0] + d[0] * r, STAR[1] + d[1] * r * flat, STAR[2] + d[2] * r, r * (0.0011 + 0.0042 * random() ** 7)], i * 4);
    const lum = 0.35 + 2.4 * random() ** 6, k = random(), c = k < 0.45 ? [0.62, 0.76, 1.2] : k < 0.8 ? [1, 0.93, 0.85] : [1.2, 0.72, 0.42];
    B.set([...c.map(v => v * lum), random()], i * 4);
  }
  const a = attribute('aA', 'vec4'), b = attribute('aB', 'vec4');
  const s = streak(a.xyz, a.xyz, a.w, 0.7, 5, b.rgb.mul(U.dive).mul(1.5), float(1), U.magnify);
  const stars = mesh(instanced(count, { aA: A, aB: B }), additive(s.clip, vec4(s.light.mul(spot(s.shape)), 1)), 5);

  const n = 420, P = new Float32Array(n * 4), C = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const r = 3.4 * Math.exp(-7.4 * random()), d = random.dir();
    P.set([STAR[0] + d[0] * r, STAR[1] + d[1] * r * 0.24, STAR[2] + d[2] * r, r * random.range(0.5, 1.1)], i * 4);
    const pink = random() < 0.3;
    C.set([...(pink ? [0.62, 0.17, 0.24] : [0.13, 0.24, 0.5]).map(v => v * random.range(0.014, 0.045)), random() * 9], i * 4);
  }
  const p = attribute('aP', 'vec4'), c = attribute('aC', 'vec4'), q = positionGeometry.xy;
  const v = U.view.mul(vec4(p.xyz, 1)).xyz.mul(U.magnify), z = v.z.negate(), size = p.w.mul(U.magnify);
  const px = size.mul(U.proj.y).mul(U.res.y).mul(0.5).div(z.max(0.0001));
  const on = smoothstep(size.mul(0.25), size.mul(1.1), z).mul(U.dive);
  const clip = vec4(toPx(vec3(v.xy, z.max(0.2).negate())).add(q.mul(px)).div(U.res).mul(2).mul(smoothstep(0, 0.001, on)), 0.5, 1);
  const uv = varying(vec3(q, c.w)), light = varying(c.rgb.mul(on));
  const f = texture3D(noise, vec3(uv.xy.mul(0.33).add(uv.z), uv.z.mul(0.37))).level(0);
  const body = exp(dot(uv.xy, uv.xy).mul(-4.5)).sub(0.011).max(0).mul(pow(smoothstep(0.3, 0.85, f.g.mul(0.6).add(f.r.mul(0.5))), 1.7));
  const gas = mesh(instanced(n, { aP: P, aC: C }), additive(clip, vec4(light.mul(body).mul(mix(0.5, 0.35, uv.z.div(9))), 1)), 4.5);
  return [stars, gas];
}
