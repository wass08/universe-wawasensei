import * as THREE from 'three/webgpu';
import {
  Fn, Loop, vec2, vec3, vec4, float, length, dot, max, min, clamp, mix, exp, pow, sqrt, smoothstep, step, texture, texture3D, asin, atan, normalize, reflect, uniform,
} from 'three/tsl';
import { U } from './uniforms.js';
import { mesh } from './particles.js';
import { clipNode, fullscreen, rayDir, jitter } from './volumes.js';
import { deepStars } from './sky.js';
import { NEW_YORK, SUN } from './timeline.js';

const LON0 = -90 * Math.PI / 180; // longitudes are measured from here, so the map seam stays on the far side
const V = a => vec3(...a);

// Earth, ray-traced: NASA day and night maps, a cloud deck with shadows, sea glint and a scattering atmosphere.
export function earth(maps, noise) {
  const sun = V(SUN);
  const node = Fn(() => {
    const rd = rayDir().toVar(), ro = U.camPos;
    const b = dot(ro, rd).toVar(), c = dot(ro, ro).sub(1).toVar(), h = b.mul(b).sub(c).toVar();
    const hit = step(0, h).mul(step(b, 0)).toVar();
    const t = b.negate().sub(sqrt(max(h, 0))).toVar();
    const n = normalize(ro.add(rd.mul(max(t, 0)))).toVar();
    const lon = atan(n.x.mul(Math.cos(LON0)).sub(n.z.mul(Math.sin(LON0))), n.x.mul(Math.sin(LON0)).add(n.z.mul(Math.cos(LON0))));
    const lat = asin(clamp(n.y, -1, 1));
    const uv = vec2(lon.add(LON0).div(Math.PI * 2).add(0.5), lat.div(Math.PI).add(0.5)).toVar();
    // A closer pair of maps around New York.
    const deg = vec2(lon.add(LON0), lat).mul(180 / Math.PI).toVar();
    const near = deg.sub(vec2(-79.97, 34.77)).div(12).toVar();
    const inside = smoothstep(0, 0.1, min(min(near.x, near.y), min(near.x.oneMinus(), near.y.oneMinus()))).toVar();
    const day = mix(texture(maps.day, uv).rgb, texture(maps.dayNY, near).rgb, inside).toVar();
    const night = mix(texture(maps.night, uv).rgb, texture(maps.nightNY, near).rgb, inside).toVar();
    const extra = texture(maps.extra, uv).toVar();
    const water = smoothstep(0.02, 0.2, extra.g).oneMinus();

    const mu = dot(n, sun).toVar();
    const tangent = normalize(sun.sub(n.mul(mu)));
    const alt = length(ro).sub(1).toVar();
    // Clouds: the map gives the weather, noise gives the edges once we are close.
    const fluff = texture3D(noise, n.mul(9)).level(0).g.mul(0.6).add(texture3D(noise, n.mul(37)).level(0).g.mul(0.4)).sub(0.62);
    const cloudAt = e => smoothstep(0.16, 0.78, e);
    const cloud = cloudAt(extra.b.add(fluff.mul(0.5).mul(smoothstep(0.03, 0.4, extra.b)))).toVar();
    const shade = cloudAt(texture(maps.extra, uv.add(vec2(dot(tangent, vec3(Math.cos(LON0), 0, -Math.sin(LON0))), tangent.y).mul(0.0011))).b);

    const lit = smoothstep(-0.06, 0.32, mu).mul(max(mu, 0).mul(0.75).add(0.25)).toVar();
    const dusk = mix(vec3(1.25, 0.5, 0.2), vec3(1, 0.97, 0.92), smoothstep(-0.02, 0.3, mu));
    const ground = pow(day, vec3(1.12)).mul(2.5).mul(mix(vec3(1), vec3(0.62, 0.85, 1.1), water)).toVar();
    const relief = extra.r.sub(texture(maps.extra, uv.add(vec2(0.0004, 0))).r).mul(3).add(1).clamp(0.4, 1.7);
    const glint = pow(max(dot(reflect(rd, n), sun), 0), 70).mul(water).mul(0.55);
    const surface = ground.mul(relief).mul(shade.mul(0.55).oneMinus()).add(vec3(1, 0.86, 0.65).mul(glint)).mul(lit).mul(dusk).toVar();

    // City lights: keep the lamps, drop the blue base of the map.
    const lamps = pow(max(night.r.sub(0.035), 0), 1.12).toVar();
    const sparkle = mix(1, smoothstep(0.42, 0.85, texture3D(noise, n.mul(150)).level(0).b).mul(2.4), smoothstep(0.25, 0.04, alt));
    const dark = smoothstep(-0.13, 0.09, mu).oneMinus().toVar();
    const lights = mix(vec3(1, 0.5, 0.2), vec3(1, 0.86, 0.66), smoothstep(0.1, 0.9, lamps)).mul(lamps).mul(sparkle).mul(dark).mul(mix(9, 0.9, smoothstep(0.7, 0.03, alt)));
    const moonlit = day.mul(vec3(0.012, 0.018, 0.034)).add(vec3(0.002, 0.0032, 0.0068));

    const white = vec3(0.92, 0.95, 1).mul(lit.mul(dusk)).mul(extra.b.mul(0.45).add(0.62)).add(vec3(0.003, 0.0045, 0.008));
    const body = mix(surface.add(moonlit).add(lights), white.add(lights.mul(0.22)), cloud.mul(0.94)).toVar();

    // Atmosphere: single scattering, marched through a thin shell.
    const TOP = 1.022, H = 0.0052;
    const ht = b.mul(b).sub(dot(ro, ro).sub(TOP * TOP)).toVar(), root = sqrt(max(ht, 0));
    const start = max(b.negate().sub(root), 0).toVar(), end = mix(b.negate().add(root), t, hit).toVar();
    const N = 12, dt = max(end.sub(start), 0).div(N).toVar(), s = start.add(dt.mul(jitter())).toVar();
    const beta = vec3(5.8, 13.5, 33.1).mul(1.55), T = vec3(1).toVar(), air = vec3(0).toVar();
    Loop(N, () => {
      const p = ro.add(rd.mul(s)).toVar(), r = length(p).toVar();
      const rho = exp(r.sub(1).div(-H)).mul(dt).toVar(), m = dot(p, sun).div(r).toVar();
      const slant = float(H).div(max(m, 0).add(float(0.09).div(max(m, 0).mul(9).add(1))));
      const toSun = exp(beta.mul(exp(r.sub(1).div(-H))).mul(slant).mul(-1)).mul(smoothstep(-0.16, 0.06, m));
      const step1 = exp(beta.mul(rho).negate());
      air.addAssign(T.mul(toSun).mul(step1.oneMinus()));
      T.mulAssign(step1);
      s.addAssign(dt);
    });
    // Night airglow keeps the dark limb readable.
    const rim = pow(dot(rd, n).add(1).clamp(0, 1), 5).mul(hit).mul(vec3(0.018, 0.04, 0.075));
    const phase = pow(dot(rd, sun), 2).mul(0.55).add(0.75);
    const col = body.add(rim).mul(hit).mul(mix(vec3(1), T, 0.75)).add(air.mul(phase).mul(1.15).mul(step(0, ht)));
    return vec4(col.add(deepStars(rd).mul(hit.oneMinus()).mul(T)), 1);
  })();
  const m = new THREE.NodeMaterial();
  m.vertexNode = clipNode();
  m.fragmentNode = node;
  m.depthTest = m.depthWrite = false;
  return mesh(fullscreen(), m, 0);
}
export const nyDirection = uniform(new THREE.Vector3(...NEW_YORK));
