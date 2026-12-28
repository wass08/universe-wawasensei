import * as THREE from 'three/webgpu';
import { rng } from './random.js';

// Tileable 3D noise: r = smooth fbm, g = ridged fbm, b = fine fbm. All roughly 0..1.
export function noiseVolume(size = 64) {
  const random = rng(7), P = 64;
  const lattice = Float32Array.from({ length: P * P * P }, () => random());
  const fade = x => x * x * x * (x * (x * 6 - 15) + 10);
  const lerp = (a, b, s) => a + (b - a) * s;
  const value = (x, y, z, period, off) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const fx = fade(x - xi), fy = fade(y - yi), fz = fade(z - zi);
    const at = (i, j, k) => lattice[((i % period) + off) % P + P * (((j % period) + off * 3) % P + P * (((k % period) + off * 7) % P))];
    return lerp(
      lerp(lerp(at(xi, yi, zi), at(xi + 1, yi, zi), fx), lerp(at(xi, yi + 1, zi), at(xi + 1, yi + 1, zi), fx), fy),
      lerp(lerp(at(xi, yi, zi + 1), at(xi + 1, yi, zi + 1), fx), lerp(at(xi, yi + 1, zi + 1), at(xi + 1, yi + 1, zi + 1), fx), fy), fz);
  };
  const data = new Uint16Array(size ** 3 * 4), half = THREE.DataUtils.toHalfFloat;
  let o = 0;
  for (let z = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const X = x / size, Y = y / size, Z = z / size;
    let a = 0, b = 0, c = 0, amp = 0.5;
    for (let i = 0, f = 4; i < 4; i++, f *= 2, amp *= 0.5) {
      a += amp * value(X * f, Y * f, Z * f, f, 3 + i * 5);
      b += amp * (1 - Math.abs(value(X * f, Y * f, Z * f, f, 29 + i * 5) * 2 - 1));
      if (i < 2) c += (i ? 0.35 : 0.65) * value(X * f * 4, Y * f * 4, Z * f * 4, f * 4, 47 + i * 5);
    }
    data[o++] = half(a / 0.9375); data[o++] = half(b / 0.9375); data[o++] = half(c); data[o++] = half(1);
  }
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.type = THREE.HalfFloatType;
  tex.format = THREE.RGBAFormat;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}
