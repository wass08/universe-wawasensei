import * as THREE from 'three/webgpu';
import {
  Fn, If, vec2, vec3, vec4, float, length, dot, max, clamp, mix, exp, pow, sqrt, smoothstep, texture, texture3D, sin, cos,
} from 'three/tsl';
import { U } from './uniforms.js';
import { additive, mesh, HERO_R } from './particles.js';
import { starlight, CREAM, WARM, winding, ignition } from './galaxyMap.js';
import { clipNode, fullscreen, rayDir } from './volumes.js';

// Integrate the spheroid analytically, then intersect the thin molecular layer.
export function heroGalaxy(map, noise) {
  const node = Fn(() => {
    const rd = rayDir().toVar(), ro = U.camPos.div(HERO_R).toVar();
    const k = float(1).sub(U.form).toVar();
    const dy = max(rd.y.negate(), 0.04).toVar();
    const t = ro.y.div(dy).toVar(), middle = ro.add(rd.mul(t)).toVar();
    const T = vec3(1).toVar(), col = vec3(0).toVar();
    const along = dot(ro, rd).toVar(), b2 = max(dot(ro, ro).sub(along.mul(along)), 0).toVar(), b = sqrt(b2).toVar();
    const radius = b.mul(k.mul(0.32).add(1));
    const bulge = CREAM.mul(float(0.00048).div(pow(radius.mul(radius).add(0.00038), 1.22)))
      .add(WARM.mul(exp(radius.mul(k.mul(9).add(7)).negate()).mul(0.62))).mul(smoothstep(0.06, 0.61, radius).oneMinus()).mul(U.heroLight).toVar();
    If(rd.y.lessThan(-0.01).and(length(middle.xz).lessThan(1.1)), () => {
      const r = length(middle.xz).toVar();
      const n = texture3D(noise, middle.mul(1.4).add(0.31)).level(0).toVar();
      const ang = winding(r, U.u, k).toVar(), c = cos(ang), s = sin(ang);
      const xz = middle.xz.add(n.rb.sub(0.5).mul(k).mul(0.1)).toVar();
      const lit = ignition(r.add(n.g.sub(0.5).mul(k).mul(0.22)), U.form).mul(U.heroLight).mul(smoothstep(0.065, 0.21, U.form)).toVar();
      const turn = v => vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)));
      const uv = turn(xz).mul(0.5).add(0.5).toVar();
      const lod = sqrt(k).mul(3.1).add(0.1).toVar();
      const m = texture(map, uv).level(lod).toVar();
      const ray = turn(rd.xz).div(dy).mul(0.00093).toVar();
      const lane = texture(map, uv.sub(ray)).level(lod).b.mul(0.34).add(m.b.mul(0.66));
      const opacity = lane.mul(lit).div(max(dy, 0.36));
      T.assign(exp(opacity.mul(vec3(-1.45, -2.1, -3.05))));
      // A fraction of the older population lies above the shock.
      const old = starlight(vec4(m.r, 0, 0, 0), r).mul(T.mul(0.88).add(0.12));
      const haze = texture(map, uv).level(4.1).toVar();
      const hii = m.a.mul(mix(2.1, 1, smoothstep(4.4, 4.85, U.u)));
      const young = starlight(vec4(0, m.g.mul(0.75), 0, hii), r).mul(T);
      const scattered = starlight(vec4(haze.r.mul(0.3), haze.g.mul(0.6), 0, haze.a.mul(0.22)), r)
        .mul(T.mul(0.85).add(0.15));
      col.addAssign(old.add(young).add(scattered).mul(lit).mul(0.67).div(max(dy, 0.4)));
    });
    const foreground = smoothstep(-0.15, 0.15, t.add(along));
    col.addAssign(bulge.mul(mix(T, vec3(1), foreground)));
    col.mulAssign(U.dive.mul(0.6).oneMinus()); // up close the map has no more detail: let the stars take over
    // A bright disc also hides what is behind it.
    const cover = float(1).sub(dot(T, vec3(0.3333))).add(dot(col, vec3(1.6)));
    return vec4(col, clamp(cover, 0, 1).mul(mix(0.27, 1, smoothstep(0, 0.17, U.form))));
  })();
  const m = additive(clipNode(), node);
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  return mesh(fullscreen(), m, 3.5);
}
