import { attribute, positionGeometry, vec2, vec3, vec4, exp, pow, smoothstep, step, texture, sin, cos, dot, varying } from 'three/tsl';
import { U } from './uniforms.js';
import { rng } from './random.js';
import { starlight, winding, ignition } from './galaxyMap.js';
import { additive, HERO_R, instanced, mesh, toPx } from './particles.js';

// Resolve blue associations, not the unresolved old population in the bulge.
export function heroStars(count, map) {
  const random = rng(99), A = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const r = 0.085 + 0.88 * random() ** 0.94;
    A.set([r, random() * 6.2832, random.normal() * 0.0035, random()], i * 4);
  }
  const a = attribute('aA', 'vec4'), c = positionGeometry.xy;
  const th = a.y.sub(winding(a.x, U.u, U.form.oneMinus()));
  const pos = vec3(cos(th).mul(a.x), a.z, sin(th).mul(a.x)).mul(HERO_R);
  const v = U.view.mul(vec4(pos, 1)).xyz;
  const m = texture(map, vec2(cos(a.y), sin(a.y)).mul(a.x).mul(0.5).add(0.5)).level(1);
  const bright = pow(a.w, 42), lum = bright.mul(12).add(0.32);
  const col = starlight(vec4(m.r.mul(0.18), m.g, 0, m.a.mul(0.45)), a.x).mul(exp(m.b.mul(-3.4)));
  const lit = ignition(a.x.add(0.055), U.form).mul(smoothstep(0.15, 0.56, U.form));
  const light = varying(col.mul(lum).mul(smoothstep(0.11, 0.29, a.x)).mul(lit).mul(U.dive.oneMinus()).mul(step(0.2, v.z.negate())));
  const radius = bright.mul(1.1).add(1.42).mul(U.res.y.div(1080));
  const clip = vec4(toPx(v).add(c.mul(radius)).div(U.res).mul(2), 0.5, 1);
  const p = varying(c), psf = exp(dot(p, p).mul(-6));
  return mesh(instanced(count, { aA: A }), additive(clip, vec4(light.mul(psf), 1)), 4);
}
