import * as THREE from 'three/webgpu';
import {
  Fn, positionGeometry, vec2, vec3, vec4, float, length, max, min, clamp, mix, exp, smoothstep, varying, step, select,
} from 'three/tsl';
import { U } from './uniforms.js';

export const HERO_R = 5; // radius of the main galaxy, in world units

export function instanced(count, attributes) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = count;
  for (const [name, array] of Object.entries(attributes)) g.setAttribute(name, new THREE.InstancedBufferAttribute(array, 4));
  return g;
}

export function additive(vertexNode, colorNode) {
  const m = new THREE.NodeMaterial();
  m.vertexNode = vertexNode;
  m.fragmentNode = colorNode;
  m.transparent = true;
  m.depthTest = m.depthWrite = false;
  m.side = THREE.DoubleSide;
  m.blending = THREE.CustomBlending;
  m.blendSrc = m.blendDst = THREE.OneFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  return m;
}

export function mesh(geometry, material, order) {
  const m = new THREE.Mesh(geometry, material);
  m.frustumCulled = false;
  m.renderOrder = order;
  return m;
}

const NEAR = 0.2;
export const toPx = v => v.xy.mul(U.proj).div(max(v.z.negate(), NEAR)).mul(U.res).mul(0.5);

// A dot smeared along its own screen motion during the shutter, with constant total light.
export function streak(now, prev, size, minPx, maxPx, light, on = float(1), scale3 = float(1)) {
  const v = U.view.mul(vec4(now, 1)).xyz.mul(scale3).toVar(), vp = U.viewPrev.mul(vec4(prev, 1)).xyz.mul(scale3).toVar();
  const a = toPx(v).toVar(), b = toPx(vp).toVar();
  const move = b.sub(a).toVar(), len = length(move).toVar();
  const L = min(len, U.res.y.mul(0.16)).toVar();
  const axis = select(len.greaterThan(0.001), move.div(max(len, 0.001)), vec2(1, 0)).toVar();
  const px = size.mul(scale3).mul(U.proj.y).mul(U.res.y).mul(0.5).div(max(v.z.negate(), NEAR)).toVar();
  const scale = U.res.y.div(1080);
  const d = clamp(px, scale.mul(minPx), scale.mul(maxPx)).toVar();
  const c = positionGeometry.xy;
  const along = c.x.mul(L.mul(0.5).add(d));
  const at = a.add(axis.mul(along.add(L.mul(0.5)))).add(vec2(axis.y.negate(), axis.x).mul(c.y.mul(d)));
  const ok = step(NEAR, v.z.negate()).mul(step(0.001, on));
  const energy = min(px.mul(px).div(d.mul(d)), 1).div(L.div(d).mul(0.6).add(1)).mul(smoothstep(NEAR, 1.4, v.z.negate()));
  return {
    clip: vec4(at.div(U.res).mul(2), 0.5, 1).mul(ok).add(vec4(0, 0, -5, 0).mul(float(1).sub(ok))),
    shape: varying(vec3(along.div(d), c.y, L.mul(0.5).div(d))),
    light: varying(light.mul(energy).mul(ok)),
  };
}
export const spot = s => {
  const x = max(s.x.abs().sub(s.z), 0), r2 = x.mul(x).add(s.y.mul(s.y));
  return max(exp(r2.mul(-3.2)).sub(0.04), 0);
};

export const blackbody = Fn(([x]) => {
  // High-contrast incandescent plasma: deep ruby-crimson -> molten lava orange -> blazing solar gold -> searing blue-white.
  const a = mix(vec3(0.45, 0.008, 0.004), vec3(1.55, 0.10, 0.012), smoothstep(0, 0.28, x));
  const b = mix(a, vec3(1.85, 0.48, 0.035), smoothstep(0.24, 0.56, x));
  const c = mix(b, vec3(1.70, 1.12, 0.48), smoothstep(0.52, 0.80, x));
  return mix(c, vec3(1.08, 1.32, 1.92), smoothstep(0.78, 1.0, x)).mul(x.mul(x).mul(4.0).add(0.05));
});
