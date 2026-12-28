import { vec3, vec2, float, floor, fract, abs, dot, exp, mix, pow, step, max, length } from 'three/tsl';

export const hash13 = p => {
  const q = fract(p.mul(0.1031)).toVar();
  const r = q.add(dot(q, q.zyx.add(31.32))).toVar();
  return fract(r.x.add(r.y).mul(r.z));
};
export const hash12 = p => hash13(vec3(p, 7.7));

// A quiet star field on the cube around the camera, one star at most per cell.
export function deepStars(rd) {
  const layer = (scale, density, power) => {
    const a = abs(rd), m = max(a.x, max(a.y, a.z));
    const face = step(m, a.x).mul(1).add(step(m, a.y).mul(2)).add(step(m, a.z).mul(4)).mul(rd.x.add(rd.y).add(rd.z).sign());
    const q = rd.div(m).mul(scale), g = mix(mix(q.xy, q.xz, step(m, a.y)), q.yz, step(m, a.x)).toVar();
    const id = floor(g), k = hash13(vec3(id, face)).toVar();
    const at = vec2(hash13(vec3(id, face.add(11))), hash13(vec3(id, face.add(23)))).mul(0.7).add(0.15);
    const d = length(fract(g).sub(at));
    const on = step(density.oneMinus(), k), lum = pow(hash13(vec3(id, face.add(41))), power).mul(1.6).add(0.05);
    const tint = mix(vec3(1, 0.8, 0.62), vec3(0.72, 0.84, 1.15), hash13(vec3(id, face.add(57))));
    return tint.mul(on).mul(lum).mul(exp(d.mul(d).mul(-160)));
  };
  return layer(float(70), float(0.12), 7).add(layer(float(190), float(0.1), 5).mul(0.55));
}
