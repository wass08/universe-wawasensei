import * as THREE from 'three/webgpu';
import {
  Fn, Loop, vec2, vec3, vec4, float, length, dot, max, mix, exp, smoothstep, sin, cos, abs, texture, texture3D,
} from 'three/tsl';
import { U } from './uniforms.js';
import { additive, mesh } from './particles.js';
import { clipNode, fullscreen, rayDir } from './volumes.js';

const rotate = (p, a) => vec2(p.x.mul(cos(a)).sub(p.y.mul(sin(a))), p.x.mul(sin(a)).add(p.y.mul(cos(a))));
const square = x => x.mul(x);

// The cloud settles onto the xz plane. Use the same orbits for gas and embedded clusters.
function flow() {
  const settle = smoothstep(1.45, 3.9, U.u), fall = smoothstep(1.18, 4.1, U.u);
  const tilt = settle.oneMinus().mul(0.79), c = cos(tilt), s = sin(tilt);
  const right = vec3(0.74, 0, 0.6726), near = vec3(-0.6726, 0, 0.74), up = vec3(0, 1, 0);
  const depth = near.mul(c).sub(up.mul(s)), normal = near.mul(s).add(up.mul(c));
  const scale = max(U.a.div(32), 0.38).mul(fall.mul(-0.59).add(1));
  const height = scale.mul(settle.mul(-0.96).add(1));
  const spin = smoothstep(0.78, 4.1, U.u).mul(7.8).sub(0.74);
  const angle = r2 => spin.mul(float(0.77).div(r2.mul(0.048).add(1)).add(0.29)).sub(0.52);
  return { right, depth, normal, scale, height, angle };
}

export function orbit(p) {
  const { right, depth, normal, scale, height, angle } = flow();
  const q = rotate(p.xy, angle(dot(p.xy, p.xy)).negate()).mul(scale);
  return right.mul(q.x).add(depth.mul(q.y)).add(normal.mul(p.z.mul(height)));
}

// March in material height, not camera depth. Even the thinnest layers stay sampled as they flatten.
export function filaments(noise, detail, layers) {
  const node = Fn(() => {
    const rd = rayDir().toVar(), ro = U.camPos, col = vec3(0).toVar(), T = float(1).toVar();
    const { right, depth, normal, scale, height, angle } = flow();
    const slope = max(dot(rd, normal).negate(), 0.08).toVar();
    const dz = 8 / layers, foreground = float(0).toVar();
    const cool = smoothstep(0.88, 1.76, U.u).toVar();
    const sample = p => texture3D(noise, p).level(0).toVar();
    Loop(layers, ({ i }) => {
      const h = float(i).add(0.5).mul(-dz).add(4).toVar();
      const t = dot(ro, normal).sub(h.mul(height)).div(slope).toVar();
      const p = ro.add(rd.mul(t)).toVar(), r = length(p).toVar();
      const plane = vec2(dot(p, right), dot(p, depth)).div(scale).toVar();
      const turn = angle(dot(plane, plane)).toVar(), feed = rotate(plane, turn).toVar();
      // Roll up a side branch around the nearer knot as it falls in.
      const d = feed.sub(vec2(-4.85, 2.4)).toVar();
      const curl = exp(dot(d, d).mul(-0.19)).mul(U.u.sub(1.65)).mul(1.6);
      const q = vec3(rotate(d, curl).add(vec2(-4.85, 2.4)), h).toVar();
      // Larger eddies carry the small ones. Leave the finest dust in the moving frame.
      const wind = sample(q.mul(0.045).add(vec3(0.19, 0.31, U.u.mul(0.026))));
      const w = q.add(wind.rgb.sub(0.5).mul(vec3(2.6, 2.8, 0.85))).toVar();
      const a = sample(w.mul(0.093).add(0.13)), b = sample(w.mul(0.28).add(a.rgb.mul(0.19)));
      // Newly condensed dust has had less time to shear than the underlying gas.
      const young = rotate(plane, mix(angle(float(20)), turn, 0.28));
      const fine = sample(vec3(young, h).mul(0.84).add(0.27));
      const ridge = w.y.add(w.x.mul(0.52)).add(a.r.sub(0.5).mul(3.2)).toVar();
      const arm = exp(square(ridge).mul(-0.24).sub(square(h).mul(0.49))).toVar();
      // Use Webb's Tarantula as a scalar density octave in each stratum, not as radiance.
      const uv = rotate(q.xy.add(w.xy.sub(q.xy).mul(0.32)), h.mul(0.7)).mul(vec2(0.058, 0.1)).add(h.mul(vec2(0.25, -0.31))).add(0.49);
      const fibre = texture(detail, uv).level(U.form.mul(1.6).add(0.55)).toVar();
      const lace = dot(fibre.rgb, vec3(0.48, 0.4, 0.12)).toVar();
      const field = a.r.mul(0.39).add(b.r.mul(0.19)).add(fine.g.mul(0.09)).add(lace.mul(0.33)).toVar();
      const cloud = smoothstep(0.27, 0.74, field.add(arm.mul(0.1))).toVar();
      const edge = exp(abs(field.sub(0.55)).mul(-32)).toVar();
      const knots = square(smoothstep(0.51, 0.84, lace.mul(0.68).add(fine.b.mul(0.32))));
      const mass = square(cloud).mul(arm.mul(1.35).add(0.84)).mul(exp(square(h).mul(-0.15))).mul(dz).toVar();
      const dust = smoothstep(0.43, 0.63, a.g.mul(0.39).add(b.g.mul(0.18)).add(lace.mul(0.35)).add(fine.r.mul(0.08))).toVar();
      const light = float(1.5).div(square(r).mul(0.032).add(1)).mul(smoothstep(10, 19, length(q)).oneMinus());
      const blue = mix(vec3(0.15, 0.24, 0.55), vec3(0.21, 0.54, 0.58), smoothstep(0.38, 0.75, wind.g));
      const red = mix(vec3(0.94, 0.24, 0.24), vec3(1.24, 0.68, 0.32), smoothstep(0.34, 0.72, a.b));
      const gas = mix(blue, red, smoothstep(0.38, 0.67, wind.r.add(arm.mul(0.09))));
      const shock = smoothstep(2.38, 3.7, U.u).mul(smoothstep(2, 5, r).oneMinus());
      const ion = mix(gas, vec3(0.35, 0.59, 1), shock.mul(0.78));
      const hue = mix(vec3(1.6, 0.52, 0.16), ion, cool).add(vec3(1.3, 0.94, 0.71).mul(knots).mul(arm));
      const flakes = smoothstep(0.3, 0.72, fine.r.mul(0.6).add(fine.b.mul(0.4)));
      const lit = mass.mul(light).mul(edge.mul(1.7).add(knots.mul(2.8)).add(0.42)).mul(dust.mul(-0.97).add(1))
        .mul(mix(1, square(flakes).mul(1.6).add(0.52), smoothstep(1.65, 2.85, U.u)));
      const left = mix(1, smoothstep(-1, 1.7, r.sub(U.form.mul(4.4)).sub(0.3)), U.heroLight);
      col.addAssign(hue.mul(lit).mul(left).mul(T).mul(0.62));
      // Thin glowing gas between the dense clouds gives the volume depth.
      const veil = smoothstep(0.36, 0.7, a.r.mul(0.55).add(wind.g.mul(0.3)).add(b.g.mul(0.15))).mul(exp(square(h).mul(-0.11))).mul(dz).mul(light);
      const soft = mix(hue, vec3(1.3, 0.86, 0.55), smoothstep(6, 1, r).mul(0.5));
      col.addAssign(soft.mul(veil).mul(left).mul(T).mul(cool).mul(0.018));
      const tau = mass.mul(dust.mul(4.65).add(0.26)).toVar();
      foreground.addAssign(tau.mul(smoothstep(0, 0.8, h)).mul(left));
      T.mulAssign(exp(tau.negate()));
    });
    return vec4(col.mul(U.mist), exp(foreground.negate()));
  })();
  const material = additive(clipNode(), node);
  material.blendSrcAlpha = THREE.OneFactor;
  material.blendDstAlpha = THREE.ZeroFactor;
  return mesh(fullscreen(), material, 3);
}
