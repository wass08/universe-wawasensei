import { Fn, If, Loop, vec3, vec4, float, length, dot, max, min, clamp, mix, exp, pow, sqrt, smoothstep, texture3D } from 'three/tsl';
import { U } from './uniforms.js';
import { additive, blackbody, mesh } from './particles.js';
import { clipNode, fullscreen, jitter, rayDir } from './volumes.js';

const fall = (a, b, x) => smoothstep(a, b, x).oneMinus();

// The Big Bang: a point of light, a blinding breakout, then torn walls of plasma lit from inside, with dark cavities.
export function fireball(noise, steps) {
  const node = Fn(() => {
    const rd = rayDir().toVar(), ro = U.camPos;
    const mid = dot(ro, rd).negate().toVar(), near2 = max(dot(ro, ro).sub(mid.mul(mid)), 0).toVar();
    const R = max(U.a, 0.02).toVar(), h2 = R.mul(R).sub(near2).toVar();
    const col = vec3(0).toVar();
    If(h2.greaterThan(0).and(U.plasma.greaterThan(0.001)), () => {
      const h = sqrt(h2).toVar();
      const t0 = max(mid.sub(h), 0.05).toVar(), t1 = min(mid.add(h), t0.add(40)).toVar();
      const dt = max(t1.sub(t0), 0).div(steps).toVar(), t = t0.add(dt.mul(jitter())).toVar();
      const trans = vec3(1).toVar(), tear = smoothstep(0.1, 0.36, U.u).toVar();
      Loop(steps, () => {
        const q = ro.add(rd.mul(t)).div(R).toVar(), r = max(length(q), 0.001).toVar();
        // Squeezing the radius in noise space stretches everything outward, like ejecta.
        const s = q.mul(pow(r, -0.52)).toVar();
        const big = texture3D(noise, s.mul(0.62).add(vec3(0.13, 0.37, U.u.mul(0.03)))).level(0).toVar();
        const fil = texture3D(noise, s.mul(1.55).add(big.rgb.mul(0.55)).sub(vec3(0, U.u.mul(0.05), 0))).level(0).toVar();
        const wisp = texture3D(noise, q.mul(3.1).add(s.mul(1.4)).add(fil.rgb.mul(0.4))).level(0).toVar();
        const cavern = smoothstep(0.44, 0.64, big.r.mul(0.62).add(fil.r.mul(0.38))).toVar();
        const sheet = smoothstep(0.5, 0.88, fil.g.mul(0.62).add(wisp.g.mul(0.38))).toVar();
        const rim = r.add(big.b.sub(0.5).mul(0.6)).add(fil.g.sub(0.6).mul(0.35)).toVar();
        const wall = cavern.mul(sheet).mul(fall(0.55, 1, rim)).toVar();
        const den = mix(fall(0.1, 0.95, rim).mul(0.7), wall, tear).toVar();
        // Hottest near the centre and on the thin crests, cooling to deep red outside.
        const crest = sheet.mul(sheet).mul(cavern).toVar();
        const temp = clamp(U.heat.mul(1.12).sub(r.mul(0.5)).add(crest.mul(0.4)).sub(0.05), 0, 1);
        const lit = exp(r.mul(-3)).mul(3.4).mul(U.heat).add(0.2);
        const dl = dt.div(R).toVar();
        const k = den.mul(den.mul(0.8).add(0.2)).mul(dl).mul(9).toVar();
        const soot = cavern.mul(smoothstep(0.42, 0.75, fil.b)).mul(sheet.oneMinus()).mul(fall(0.6, 1, rim)).mul(tear).mul(dl).mul(11);
        const hydrogen = mix(vec3(1, 0.91, 1.85), vec3(1, 1.08, 1.22), smoothstep(0.2, 0.74, temp));
        const afterglow = smoothstep(0.64, 1.22, U.u).mul(vec3(0.65, 1, 1.4)).add(1);
        col.addAssign(blackbody(temp).mul(hydrogen).mul(afterglow).mul(k).mul(lit).mul(trans).mul(0.62).mul(U.plasma));
        trans.mulAssign(exp(k.mul(0.75).add(soot).mul(vec3(-0.8, -1.05, -1.3))));
        t.addAssign(dt);
      });
    });
    // The point of light, as a lens would see it.
    const d2 = near2.div(dot(ro, ro)).mul(3.6).toVar();
    const core = float(0.00026).div(d2.add(0.000006)), corona = float(0.0032).div(d2.add(0.0035)).mul(exp(d2.mul(-5)));
    col.addAssign(vec3(1, 1.05, 1.2).mul(core).add(vec3(1.2, 0.55, 0.2).mul(corona)).mul(U.spark));
    return vec4(col, 1);
  })();
  return mesh(fullscreen(), additive(clipNode(), node), 3);
}
