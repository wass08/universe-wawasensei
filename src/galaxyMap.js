import * as THREE from 'three/webgpu';
import {
  Fn, uv, vec2, vec3, vec4, length, log, cos, sin, atan, exp, pow, abs, max, smoothstep, clamp, mix,
  mx_fractal_noise_float, mx_fractal_noise_vec3, mx_noise_float, mx_worley_noise_float, texture,
} from 'three/tsl';

const rotate2 = (p, a) => { const c = cos(a), s = sin(a); return vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c))); };

// Face-on galaxy: r = old stars, g = young blue stars, b = dust, a = pink star-forming knots.
function mapNode({ seed, pitch, arms, floc, sharp }) {
  return Fn(() => {
    const p = uv().mul(2).sub(1).toVar();
    const r = length(p).toVar();
    const fbm = (v, f, id, n = 4) => mx_fractal_noise_float(vec3(v.mul(f), seed + id), n, 2.09, 0.55, 1).toVar();
    const wob = mx_fractal_noise_vec3(vec3(p.mul(3), seed), 5, 2.1, 0.46, 1).xy.toVar();
    const pw = p.add(wob.mul(0.034).mul(smoothstep(0, 0.32, r))).toVar();
    // Unwind two different pitches. The second shear pulls spurs off the shock.
    const twist = log(length(pw).add(0.075)).div(-Math.tan(pitch)).toVar();
    const q = rotate2(pw, twist).toVar(), spur = rotate2(pw, twist.mul(0.56)).toVar();
    // Fine detail is barely sheared: real arms are chains of clouds, not brushstrokes.
    const loose = rotate2(pw.add(wob.mul(0.05)), twist.mul(0.2)).toVar();
    const bend = fbm(q, 2.6, 3, 3), shear = fbm(spur, 9, 11, 5), fine = fbm(p, 69, 19);
    const wisps = fbm(loose, 21, 12), grain = mx_noise_float(vec3(p.mul(341), seed)).toVar();
    const phase = atan(q.y, q.x).mul(arms).add(bend.mul(floc)).add(shear.mul(0.21)).toVar();
    const wave = (off, width) => exp(cos(phase.sub(off)).sub(1).mul(width)).toVar();
    const tide = fbm(p, 4.8, 66), drift = fbm(spur, 7.3, 73);
    const arm = wave(0, sharp), shock = wave(tide.mul(0.26).add(0.56), 58);
    const split = wave(drift.mul(0.98).add(bend.mul(1.6)).add(1.34), 18);
    const bridge = wave(tide.mul(1.3).sub(1.84), 6).mul(smoothstep(-0.48, 0.54, bend.add(drift))).toVar();
    const feather = wave(tide.mul(0.76).add(2.06), 3).mul(smoothstep(-0.1, 0.7, wisps.add(drift))).toVar();
    const edge = smoothstep(0.42, 0.98, r.add(wob.x.mul(0.16)).add(tide.mul(0.12))).oneMinus().mul(smoothstep(0.86, 0.97, r).oneMinus()).toVar();
    const old = exp(r.mul(-3.9)).mul(arm.mul(0.6).add(0.62)).mul(fine.mul(0.2).add(1)).mul(edge);

    // Molecular clouds: a compressed inner edge, braided lanes and eroded interarm cirrus.
    const fibre = fbm(loose, 15, 23), erosion = fbm(p, 24, 31);
    const ridges = exp(abs(fibre.add(erosion.mul(0.32))).mul(-7)).toVar();
    const clumps = clamp(shear.add(erosion.mul(1.18)).add(fine.mul(0.54)).add(drift.mul(0.94)).add(0.83), 0.04, 2.3);
    const rivulets = fbm(loose, 11, 29, 5), spines = fbm(spur, 7, 38, 5);
    const filaments = max(wisps.add(shear.mul(0.73)).add(fine.mul(0.4)).add(rivulets.mul(0.62)).sub(0.08), 0);
    const dust = shock.mul(1.22).add(split.mul(0.56)).add(wave(0.65, 1.5).mul(0.23)).add(0.09)
      .mul(ridges.mul(1.6).add(0.55)).mul(clumps).add(filaments.mul(arm.add(0.56)).mul(1.05))
      .add(pow(max(spines.add(rivulets.mul(0.5)).add(fine.mul(0.3)), 0), 2).mul(0.86))
      .mul(exp(r.mul(-1.08))).mul(smoothstep(0.07, 0.3, r)).mul(edge);

    const nursery = arm.add(wave(-0.96, 6).mul(0.17)).add(split.mul(0.23)).add(bridge.mul(0.92)).add(feather.mul(0.46)).add(0.032)
      .mul(smoothstep(0.11, 0.26, r)).mul(exp(r.mul(-2.25))).mul(edge).toVar();
    const cloud = clamp(fibre.mul(0.48).add(wisps.mul(0.82)).add(fine.mul(0.85)).add(grain.mul(0.84))
      .add(drift.mul(0.84)).add(erosion.mul(0.6)).add(0.59), 0, 2.6).toVar();
    const points = (f, z, size) => pow(smoothstep(0, size, mx_worley_noise_float(vec3(pw.mul(f), seed + z))).oneMinus(), 2).toVar();
    const clusters = points(68, 4, 0.32).mul(5).add(points(157, 5, 0.39).mul(3));
    const young = nursery.mul(pow(cloud, 2.7).mul(0.95).add(0.13).add(clusters.mul(cloud).mul(1.55)));
    const pick = smoothstep(-0.018, 0.46, fbm(p, 19, 41, 3));
    const hii = points(34, 43, 0.39).add(points(71, 45, 0.28).mul(0.7)).mul(pick).mul(nursery).mul(cloud.add(0.3))
      .mul(clamp(fine.mul(1.43).add(grain).add(1.21), 0.08, 2.4));

    return max(vec4(old, young, dust, hii), 0);
  })();
}

export const WARM = vec3(1.0, 0.66, 0.36), CREAM = vec3(1.0, 0.83, 0.62);
export const BLUE = vec3(0.25, 0.51, 1.0), PINK = vec3(1.0, 0.065, 0.16);

// Inverse azimuth for both the gas and the resolved stars.
export function winding(r, u, k) {
  return u.mul(0.084).sub(0.26).sub(k.mul(k).mul(0.88).div(r.add(0.42)));
}

export function ignition(r, form) {
  return smoothstep(-0.27, 0.15, form.mul(1.13).sub(r));
}

export function starlight(m, r) {
  return mix(CREAM, WARM, smoothstep(0, 0.45, r)).mul(m.r).mul(0.75).add(BLUE.mul(m.g).mul(1.9)).add(PINK.mul(m.a).mul(6.5));
}

function bake(renderer, node, size) {
  const target = new THREE.RenderTarget(size, size, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  target.texture.anisotropy = 8;
  const material = new THREE.NodeMaterial();
  material.fragmentNode = node;
  material.depthTest = material.depthWrite = false;
  const quad = new THREE.QuadMesh(material);
  renderer.setRenderTarget(target);
  quad.render(renderer);
  renderer.setRenderTarget(null);
  material.dispose();
  return target.texture;
}

export function bakeGalaxies(renderer, heroSize) {
  const hero = bake(renderer, mapNode({ seed: 4.2, pitch: 0.3, arms: 2, floc: 1.5, sharp: 2.7 }), heroSize);
  const kinds = [
    { seed: 17.3, pitch: 0.36, arms: 2, floc: 0.8, sharp: 2.2 },
    { seed: 31.9, pitch: 0.25, arms: 3, floc: 2.4, sharp: 1.5 },
    { seed: 58.1, pitch: 0.2, arms: 2, floc: 1.6, sharp: 1.3 },
  ];
  const field = kinds.map(k => {
    const map = bake(renderer, mapNode(k), 512);
    return bake(renderer, Fn(() => {
      const m = texture(map, uv()).toVar(), r = length(uv().mul(2).sub(1));
      const core = exp(r.mul(-15)).mul(2.2);
      return vec4(starlight(m, r).mul(exp(m.b.mul(vec3(1.5, 2.3, 3.4)).negate())).add(CREAM.mul(core)), 1);
    })(), 512);
  });
  return { hero, field };
}
