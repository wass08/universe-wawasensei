import * as THREE from 'three/webgpu';
import { positionGeometry, screenCoordinate, vec2, vec4, dot, fract, normalize, varying } from 'three/tsl';
import { U } from './uniforms.js';

export const jitter = () => fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
export const fullscreen = () => new THREE.PlaneGeometry(2, 2);
export const clipNode = () => vec4(positionGeometry.xy, 0.5, 1);
export const rayDir = () => {
  const c = varying(positionGeometry.xy);
  return normalize(U.camFwd.add(U.camRight.mul(c.x.div(U.proj.x))).add(U.camUp.mul(c.y.div(U.proj.y))));
};
