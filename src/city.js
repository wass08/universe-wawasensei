import * as THREE from 'three/webgpu';
import {
  Discard, Fn, attribute, positionGeometry, normalGeometry, cameraProjectionMatrix, cameraViewMatrix, vec2, vec3, vec4, float, abs, clamp, dot, exp, floor, fract, fwidth,
  length, max, min, mix, normalize, pow, sin, smoothstep, step, texture, texture3D, varying,
} from 'three/tsl';
import { U } from './uniforms.js';
import { rng } from './random.js';
import { additive, instanced, mesh, spot } from './particles.js';
import { clipNode, fullscreen, rayDir } from './volumes.js';
import { hash12, hash13 } from './sky.js';
import { FLOOR } from './timeline.js';
import hero from './hero.json';

const project = p => cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1));
export const depthOf = p => dot(p.sub(U.camPos), U.camFwd);
const SODIUM = vec3(1, 0.56, 0.24), LED = vec3(1, 0.82, 0.62);

// Light pollution: the air itself glows, more so low over the streets.
const airglow = up => mix(vec3(0.018, 0.025, 0.052), vec3(0.001, 0.003, 0.012), smoothstep(0, 0.24, up))
  .add(vec3(0.045, 0.019, 0.006).mul(exp(abs(up).mul(-28))));
const haze = Fn(([col, p]) => {
  const v = p.sub(U.camPos).toVar(), d = length(v).toVar();
  const far = max(d.sub(650), 0).mul(0.00027).toVar();
  return mix(airglow(v.y.div(d)), col, exp(far.mul(far).negate()));
});

function surface(vertexNode, fragmentNode) {
  const m = new THREE.NodeMaterial();
  m.vertexNode = vertexNode; m.fragmentNode = fragmentNode; m.side = THREE.DoubleSide;
  return m;
}

// Average of a 0/1 stripe pattern over one pixel, so distant windows never shimmer.
const stripe = (x, half, w) => {
  const f = fract(x).sub(0.5).abs(), r = max(w, 0.0001);
  return mix(smoothstep(half.sub(r), half.add(r), f).oneMinus(), half.mul(2), smoothstep(0.24, 0.63, r));
};

function facades(buffer, glow, noise) {
  const head = new Uint32Array(buffer, 0, 2), [vertices, indices] = head;
  const data = new THREE.InterleavedBuffer(new Int16Array(buffer, 8, vertices * 8), 8);
  const g = new THREE.BufferGeometry();
  g.setAttribute('aPos', new THREE.InterleavedBufferAttribute(data, 4, 0, true));
  g.setAttribute('aWall', new THREE.InterleavedBufferAttribute(data, 4, 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer.slice(8 + vertices * 16, 8 + vertices * 16 + indices * 4)), 1));
  const S = 32767 / 8, a = attribute('aPos', 'vec4'), b = attribute('aWall', 'vec4');
  const P = varying(a.xyz.mul(S)), W = varying(vec4(a.w.mul(S), b.x.mul(S), b.y.mul(32767), 0)), N = varying(vec3(b.z, 0, b.w));

  const node = Fn(() => {
    const n = vec3(N).toVar(), u = W.x.toVar(), H = W.y.toVar(), id = floor(W.z.add(0.5)).toVar(), y = max(P.y, 0).toVar();
    const wall = step(0.25, dot(n, n)).toVar();
    const r1 = hash12(vec2(id, 1.3)).toVar(), r2 = hash12(vec2(id, 5.1)).toVar(), r3 = hash12(vec2(id, 9.7)).toVar(), r4 = hash12(vec2(id, 14.9)).toVar();
    const tower = smoothstep(60, 110, H).mul(step(0.38, r1)).toVar();
    const cell = vec2(mix(r2.mul(1.1).add(2.35), 1.65, tower), mix(r3.mul(0.45).add(3.05), 3.95, tower)).toVar();
    const g2 = vec2(u, y.sub(0.6)).div(cell).toVar(), w = fwidth(g2).toVar(), ij = floor(g2).toVar();
    const bay = stripe(g2.x, mix(r1.mul(0.11).add(0.23), 0.43, tower), w.x.mul(0.68));
    const band = stripe(g2.y, mix(float(0.28), float(0.33), tower), w.y.mul(0.68)).toVar();
    const pane = bay.mul(band).toVar();
    // Suites share a switch and colour. Sometimes the whole floor is still at work.
    const suite = vec3(floor(ij.x.div(mix(2, 4, tower))), ij.y, id).toVar();
    const room = hash13(suite).toVar(), storey = hash12(vec2(ij.y, id.add(0.5))).toVar();
    const k = hash13(vec3(ij, id.add(31))).toVar(), tint = hash13(suite.add(3.7)).toVar();
    const share = r4.mul(r4).mul(0.34).add(0.055).toVar(), office = tower.mul(share.mul(0.5)).toVar();
    const open = max(step(room, share), step(storey, office)).toVar();
    const far = smoothstep(0.32, 1.22, max(w.x.mul(0.52), w.y)).toVar();
    const warm = mix(vec3(1, 0.36, 0.09), vec3(1, 0.83, 0.52), tint);
    const cool = mix(vec3(1, 0.91, 0.71), vec3(0.48, 0.79, 1), tint);
    const lamp = mix(warm, cool, max(tower.mul(step(0.58, r3)), step(0.89, tint))).toVar();
    const blind = smoothstep(k.sub(0.035), k.add(0.035), fract(g2.y)).mul(0.8).add(0.2);
    const sash = stripe(g2.x.add(0.5), float(0.464), w.x.mul(0.7));
    const transom = stripe(g2.y.add(0.31), float(0.476), w.y.mul(0.68));
    const interior = blind.mul(sash).mul(transom).mul(fract(g2.y).mul(1.83).add(0.05)).mul(k.mul(1.6).add(0.26));
    const level = mix(2, 1.05, tower).mul(r2.mul(1.5).add(0.38)).toVar();
    const mean = mix(vec3(1, 0.65, 0.34), vec3(0.8, 0.86, 0.9), tower.mul(step(0.58, r3)));
    // Leave a lower frequency pattern of occupied floors after individual panes disappear.
    const zone = texture3D(noise, vec3(u.mul(0.008), y.mul(0.022), y.mul(0.007).add(r1))).level(0).r;
    const block = smoothstep(0.38, 0.76, zone).toVar();
    const avg = share.add(share.oneMinus().mul(office)).mul(block.mul(block).mul(2.2).add(0.08));
    const activity = block.mul(0.88).add(0.58);
    const windows = mix(lamp.mul(interior).mul(open).mul(activity), mean.mul(avg), far).mul(level).mul(pane);

    // Stone and glass, lit from below by the street.
    const uv = P.xz.add(n.xz.mul(9)).div(6000).add(0.5), street = texture(glow, uv).level(3).r;
    const upLight = vec3(1, 0.43, 0.16).mul(street).mul(exp(y.div(-20)).mul(2.4).add(exp(y.div(-65)).mul(0.16)));
    const stain = texture3D(noise, P.mul(0.021)).level(0).r.mul(1.1).add(0.36);
    const stone = mix(vec3(0.17, 0.085, 0.06), vec3(0.6, 0.58, 0.57), r2).mul(stain).toVar();
    const moon = max(dot(n, normalize(vec3(0.8, 0.4, 0.45))), 0).mul(0.05).add(0.009);
    const ribs = stripe(g2.x, float(0.41), w.x).mul(0.56).add(0.5).mul(band.mul(0.32).add(0.68));
    const base = stone.mul(upLight.add(vec3(0.36, 0.58, 1).mul(moon))).mul(ribs).mul(pane.mul(0.86).oneMinus());
    // Reflect the light map in the curtain wall, rougher on the older buildings.
    const ray = normalize(P.sub(U.camPos)).toVar(), reflected = ray.sub(n.mul(dot(ray, n).mul(2)));
    const hit = P.xz.add(reflected.xz.mul(y.div(max(ray.y.negate(), 0.22))));
    const shine = texture(glow, hit.div(6000).add(0.5)).level(4.6).r;
    const horizon = texture3D(noise, reflected.mul(vec3(2, 0.52, 2)).add(P.mul(vec3(0.006, 0.002, 0.006)))).level(0).r;
    const sky = vec3(0.021, 0.055, 0.094).mul(pow(horizon, 4)).mul(mix(k.mul(0.6).add(0.7), 1, far));
    const glass = sky.add(vec3(0.52, 0.27, 0.09).mul(shine.mul(shine))).mul(pane).mul(tower.mul(r3.mul(1.35).add(0.34)).add(0.18));
    const reveal = smoothstep(0.04, 0.66, dot(ray, n).negate()).mul(0.88).add(0.12);
    const shop = step(y, 4.6).mul(step(0.35, r4)).mul(step(0.8, y)).mul(street).mul(bay);
    const sign = step(0.9, r3).mul(step(P.z, -65)).mul(step(abs(y.sub(15)), 6)).mul(step(fract(u.div(50)), 0.35));
    const ad = mix(vec3(0.26, 1, 1.7), vec3(1.8, 0.24, 0.09), step(0.52, r1)).mul(sign).mul(3.8);
    const crown = smoothstep(150, 210, H).mul(step(0.4, r2)).mul(smoothstep(0.965, 0.995, y.div(H))).mul(mix(vec3(1, 0.78, 0.5), vec3(0.7, 0.85, 1.15), step(0.5, r3))).mul(0.28);
    const quiet = smoothstep(25, 105, length(P.xz)).toVar();
    const lobby = mix(LED, vec3(0.67, 0.84, 1), step(0.73, r2)).mul(shop).mul(room.mul(1.2).add(0.16));
    // Times Square washes the towers around it.
    const square = P.xz.sub(vec2(210, -1220)), wash = vec3(0.9, 0.62, 1).mul(exp(dot(square, square).div(-26000))).mul(exp(y.div(-75))).mul(0.42);
    const facade = base.add(glass).add(wash.mul(stain)).add(windows.mul(reveal)).add(lobby).mul(quiet.mul(0.74).add(0.42)).add(ad.mul(0.62)).add(crown);

    const tar = texture3D(noise, P.mul(0.05)).level(0).b;
    const above = texture(glow, P.xz.div(6000).add(0.5)).level(5).r;
    const roof = vec3(0.5, 0.55, 0.7).mul(tar.mul(0.012).add(0.003)).add(SODIUM.mul(above).mul(0.022)).add(LED.mul(pow(texture3D(noise, P.mul(0.09).add(r1)).level(0).g, 14)).mul(0.5));
    return vec4(haze(min(mix(roof, facade, wall), vec3(8)), P), max(depthOf(P), 0.1));
  })();
  const m = mesh(g, surface(project(a.xyz.mul(S)), node), 1);
  m.material.side = THREE.FrontSide;
  m.userData.indices = indices;
  return m;
}

// Each baked ring is four wall vertices per edge, then one roof vertex per edge.
function rooftops(buffer, beacons) {
  const v = new Int16Array(buffer, 8, new Uint32Array(buffer, 0, 1)[0] * 8), random = rng(371);
  const boxes = [], tanks = [];
  const box = (x, y, z, w, h, d, light, dx = 1, dz = 0) => boxes.push(x, y + h / 2, z, light, w, h, d, random(), dx, dz, 0, 0);
  for (let i = 0; i < v.length;) {
    const start = i, H = v[i + 4] / 8, seed = v[i + 5], dist = Math.hypot(v[i], v[i + 2]) / 8;
    while (v[i + 1] === 0) i += 32;
    if (i === start) throw new Error('Expected four wall vertices per edge in buildings.bin');
    const end = i;
    i += (end - start) / 4;
    if (H < 13 || dist > Math.min(2200, H * 9 + 300)) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const rim = H > 120 && random() < 0.28 ? random.range(0.5, 1.6) : 0.02;
    const edges = [];
    for (let j = start; j < end; j += 32) {
      const x = v[j] / 8, z = v[j + 2] / 8, dx = v[j + 8] / 8 - x, dz = v[j + 10] / 8 - z, l = Math.hypot(dx, dz);
      if (!l) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      edges.push([x, z, dx, dz, l * l]);
      if (l > 2 && (H > 70 || dist < 460)) box(x + dx / 2, H - 0.1, z + dz / 2, l, 1.1, 0.55, rim, dx / l, dz / l);
      // Limestone piers catching floodlights up the last few storeys.
      if (H > 195 && l > 10 && seed % 5 < 2) {
        const h = H * (0.11 + (seed % 7) * 0.04);
        for (let k = 0, m = Math.ceil(l / (5 + seed % 9)); k <= m; k++) {
          boxes.push(x + dx * k / m, H - h / 2, z + dz * k / m, -1, 1.05, h, 0.88, (seed % 13) / 13, dx / l, dz / l, 0, 0);
        }
      }
    }
    // Fit the plant room inside even a concave footprint.
    let cx, cz, r = 0;
    for (let a = 1; a < 6; a += 2) for (let b = 1; b < 6; b += 2) {
      const x = x0 + (x1 - x0) * a / 6, z = z0 + (z1 - z0) * b / 6;
      let inside = false, d = 900;
      for (const [X, Z, dx, dz, l2] of edges) {
        const u = x - X, w = z - Z, t = Math.max(0, Math.min(1, (u * dx + w * dz) / l2));
        if ((w > 0) !== (w > dz) && u < dx * w / dz) inside = !inside;
        d = Math.min(d, (u - dx * t) ** 2 + (w - dz * t) ** 2);
      }
      if (inside && d > r * r) { r = Math.sqrt(d); cx = x; cz = z; }
    }
    if (r < 2) continue;
    const tall = H > 120, crown = tall && random() < 0.19, lamp = crown ? random.range(0.33, 1.9) : random.range(0.004, 0.065);
    let y = H;
    const steps = tall ? (crown && r < 14 ? 3 : 2) : 1;
    for (let k = 0; k < steps; k++) {
      const h = tall ? random.range(3, crown ? 13 : 7) : random.range(2, 4.5), s = r * (1.32 - k * 0.4);
      box(cx, y, cz, s, h, s * 0.86, k ? lamp : lamp * 0.42); y += h;
    }
    if (tall && random() < 0.41) {
      const mast = random.range(6, 31);
      box(cx, y, cz, 0.85, mast, 0.85, lamp * 0.18); y += mast;
      beacons.push([cx, y + 0.8, cz, -1]);
    } else if (!tall && r > 4 && random() < 0.38) {
      tanks.push(cx, y + 2.2, cz, 0.015, 3.8, 4.4, 3.8, random(), 1, 0, 0, 0);
    } else box(cx - r * 0.18, y, cz, r * 0.42, 1.6, r * 0.32, 0.025);
  }
  return [boxes, tanks].map((list, i) => {
    const g = new THREE.InstancedBufferGeometry(), shape = i ? new THREE.CylinderGeometry(0.48, 0.5, 1, 10) : new THREE.BoxGeometry();
    g.setIndex(shape.index);
    for (const name of ['position', 'normal']) g.setAttribute(name, shape.getAttribute(name));
    g.instanceCount = list.length / 12;
    const data = new THREE.InstancedInterleavedBuffer(new Float32Array(list), 12);
    for (const [j, name] of ['aCentre', 'aSize', 'aAxis'].entries()) g.setAttribute(name, new THREE.InterleavedBufferAttribute(data, 4, j * 4));
    const a = attribute('aCentre', 'vec4'), b = attribute('aSize', 'vec4'), dir = attribute('aAxis', 'vec4');
    const q = positionGeometry.mul(b.xyz), p = a.xyz.add(vec3(q.x.mul(dir.x).sub(q.z.mul(dir.y)), q.y, q.z.mul(dir.x).add(q.x.mul(dir.y))));
    const P = varying(p), local = varying(q), n = varying(normalGeometry), light = varying(vec3(a.w, b.w, positionGeometry.y));
    const node = Fn(() => {
      const ribs = stripe(local.x.add(local.z).div(2.5), float(0.38), float(0.14));
      const side = n.z.mul(0.4).add(0.6).mul(ribs.mul(0.68).add(0.32)).mul(exp(clamp(light.z, -0.5, 0.5).mul(-2)));
      const col = mix(vec3(1, 0.59, 0.24), vec3(0.52, 0.78, 1), step(0.56, light.y));
      const pier = pow(clamp(light.z.add(0.5), 0, 1), 2.4).mul(light.y.mul(1.8).add(0.24)).add(0.018);
      const level = mix(light.x.mul(mix(side, 0.14, abs(n.y))), pier, step(light.x, -0.5));
      return vec4(haze(col.mul(level).add(vec3(0.009, 0.014, 0.022).mul(max(n.y, 0))), P), depthOf(P));
    })();
    return mesh(g, surface(project(p), node), 2);
  });
}

// A metre per texel: walks and their light falloff, then the Pond and the Lake.
const parkUV = p => p.xz.add(vec2(512, 0)).div(vec2(1024, 2048));
function parkMap(streets) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1024, height: 2048 });
  const ctx = canvas.getContext('2d'), s = new Float32Array(streets);
  ctx.fillStyle = 'black'; ctx.fillRect(0, 0, 1024, 2048); ctx.translate(512, 0);
  ctx.lineCap = 'round'; ctx.beginPath();
  for (let i = 0; i < s.length; i += 6) {
    if (s[i + 1] < 32 || s[i + 1] > 2050 || Math.abs(s[i]) > 403) continue;
    ctx.moveTo(s[i], s[i + 1]); ctx.lineTo(s[i + 2], s[i + 3]);
  }
  for (const [width, color] of [[44, '#001800'], [24, '#004500'], [13, '#179900'], [5, '#ffff00']]) {
    ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke();
  }
  ctx.fillStyle = '#0000ff';
  ctx.fill(new Path2D('M-343 103 C-312 50 -225 102 -180 92 S-58 98 -81 139 C-119 175 -183 131 -216 198 S-273 232 -299 211 Q-355 204 -343 103 Z'));
  ctx.fill(new Path2D('M-157 1282 Q-204 1150 -84 1162 C-50 1165 -58 1092 33 1100 S96 1157 137 1155 Q204 1170 173 1237 C114 1241 162 1294 72 1321 S26 1378 -79 1382 Q-126 1368 -157 1282 Z'));
  const map = new THREE.CanvasTexture(canvas); map.flipY = false;
  return { map, mask: ctx.getImageData(0, 0, 1024, 2048).data };
}

function ground(glow, noise, map) {
  const g = new THREE.PlaneGeometry(14000, 14000);
  g.rotateX(-Math.PI / 2);
  const P = varying(positionGeometry);
  const node = Fn(() => {
    const uv = P.xz.div(6000).add(0.5), inside = step(abs(P.x), 2950).mul(step(abs(P.z), 2950)).toVar();
    const l = texture(glow, uv).r.mul(inside).toVar(), soft = texture(glow, uv).level(3.5).r.mul(inside);
    const n = texture3D(noise, P.mul(0.013)).level(0).toVar();
    const park = step(-425, P.x).mul(step(P.x, 425)).mul(step(24, P.z)).mul(step(P.z, 4000));
    const road = vec3(1, 0.5, 0.2).mul(soft.mul(soft).mul(1.3).add(l.mul(0.055)));
    // Beyond the map: Queens and New Jersey as loose points of light, with dark rivers in between.
    const c = P.xz.div(38).toVar(), id = floor(c), k = hash12(id), w = fwidth(c.x);
    const dotted = mix(exp(length(fract(c).sub(vec2(hash12(id.add(7)), hash12(id.add(19))).mul(0.6).add(0.2))).mul(-9)).mul(6), 0.6, smoothstep(0.3, 1, w)).mul(step(0.62, k));
    const shore = max(smoothstep(1950, 2150, P.x), max(smoothstep(-2550, -2700, P.x), smoothstep(-2950, -3050, P.z)));
    const beyond = SODIUM.mul(dotted).mul(shore).mul(inside.oneMinus().max(shore)).mul(0.3);
    const paths = texture(map, parkUV(P)).toVar();
    const lawn = vec3(0.006, 0.012, 0.01).mul(n.r.add(0.3));
    const pools = paths.r.mul(l.mul(1.6).add(0.035)).add(paths.g.mul(0.045));
    const grass = lawn.add(SODIUM.mul(pools)).mul(park).mul(step(P.z, 2048));
    // Wind breaks reflected shafts of light into little horizontal glints.
    const ripple = texture3D(noise, P.mul(vec3(0.023, 0, 0.16))).level(0).b;
    const view = normalize(P.sub(U.camPos)).toVar();
    const az = view.x.div(max(0.28, view.z.negate())).mul(53).add(ripple.sub(0.5).mul(1.5)).toVar();
    const shaft = hash12(vec2(floor(az), 7.2)).toVar();
    const glint = pow(shaft, 5).mul(smoothstep(0.02, 0.48, abs(fract(az).sub(0.5))).oneMinus()).mul(smoothstep(0.29, 0.85, ripple));
    const shimmer = smoothstep(0.16, 0.8, n.g).mul(1.5).add(0.18);
    const glimmer = mix(vec3(0.48, 0.74, 1), SODIUM, n.r).mul(glint).mul(shimmer);
    const water = vec3(0.004, 0.009, 0.019).add(glimmer.mul(smoothstep(0.3, 0.9, view.z.negate())));
    const land = road.add(beyond).add(grass).add(vec3(0.0025, 0.003, 0.004));
    return vec4(haze(mix(land, water, paths.b), P), depthOf(P));
  })();
  return mesh(g, surface(project(positionGeometry), node), 0);
}

function sky() {
  const rd = rayDir();
  const m = surface(vec4(clipNode().xy, 1, 1), vec4(airglow(normalize(rd).y), 9000));
  m.depthWrite = m.depthTest = false;
  return mesh(fullscreen(), m, -1);
}

function trees(count, park, noise) {
  const random = rng(404), A = new Float32Array(count * 4), FRONT = Math.floor(count * 0.42);
  for (let i = 0; i < FRONT;) {
    const x = random.range(-200, 200), z = random.range(30, 64), R = random.range(3.4, 5.6), y = random.range(5.5, 8.5);
    for (let k = 0; k < 17 && i < FRONT; k++) {
      const d = random.dir(), up = Math.abs(d[1]) * 1.15 - 0.25;
      A.set([x + d[0] * R, z + d[2] * R, -random.range(1.1, 2.3), y + up * R], i++ * 4);
    }
  }
  for (let i = FRONT; i < count;) {
    const x = random.range(-397, 397), z = 60 + 1720 * random() ** 1.4;
    const k = (Math.floor(x + 512) + Math.floor(z) * 1024) * 4;
    if (park.mask[k + 2] || park.mask[k] > 80 || (park.mask[k + 1] > 130 && random() < 0.8)) continue;
    A.set([x, z, random.range(4.5, 10.6), random()], i++ * 4);
  }
  const ball = new THREE.IcosahedronGeometry(1, 2), g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', ball.getAttribute('position'));
  g.instanceCount = count;
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4));
  const a = attribute('aA', 'vec4'), q = positionGeometry;
  const n = texture3D(noise, q.mul(0.23).add(a.w.mul(7))).level(0);
  const clump = step(a.z, 0), size = abs(a.z), radius = size.mul(n.g.mul(1.32).add(n.b.mul(0.42)).add(0.08));
  const p = vec3(a.x, mix(size.mul(0.91), a.w, clump), a.y).add(q.mul(radius).mul(vec3(1.06, 0.81, 1)));
  const P = varying(p), Q = varying(q), species = varying(fract(a.w.mul(3.7)));
  const node = Fn(() => {
    const leaf = texture3D(noise, P.mul(0.31)).level(0).toVar(), near = smoothstep(420, 160, length(P.sub(U.camPos))).toVar();
    // Leaves at the silhouette: holes that grow towards the edge of each clump.
    const facing = abs(dot(normalize(Q), normalize(U.camPos.sub(P)))), hole = texture3D(noise, P.mul(0.72)).level(0).b;
    Discard(near.greaterThan(0.01).and(hole.lessThan(smoothstep(0.62, 0.05, facing).mul(near).mul(0.75))));
    const l = texture(park.map, parkUV(P)).level(2).g;
    const edge = smoothstep(88, 28, P.z).add(smoothstep(342, 405, abs(P.x)));
    const under = max(Q.y.mul(-0.52).add(0.64), 0), key = max(Q.x.mul(0.52).add(Q.y).sub(Q.z.mul(0.34)), 0);
    const lamps = vec3(0.15, 0.088, 0.024).mul(l.add(edge.mul(0.22))).mul(under.mul(under).mul(1.2));
    const top = mix(vec3(0.003, 0.007, 0.007), vec3(0.007, 0.013, 0.009), species).mul(key.add(0.1));
    return vec4(haze(lamps.add(top).mul(leaf.g.mul(leaf.b).mul(leaf.r).mul(6.5)), P), depthOf(P));
  })();
  return mesh(g, surface(project(p), node), 2);
}

// Long exposure on the asphalt, with brighter moving lights on top.
function lanes(segments) {
  const ends = [], params = [];
  for (const [x, z, X, Z, width, l] of segments) {
    const ave = Math.abs(Z - z) > Math.abs(X - x);
    ends.push(...((ave ? Z > z : X > x) ? [x, z, X, Z] : [X, Z, x, z]));
    params.push(Math.min(width, 23), l, ave ? 1 : 0.48, Math.min(width / 15, 1));
  }
  const a = attribute('aEnds', 'vec4'), b = attribute('aRoad', 'vec4'), c = positionGeometry.xy;
  const dir = a.zw.sub(a.xy).div(b.y), along = c.y.mul(b.y).mul(0.5).add(a.x).add(a.y);
  const uv = varying(vec4(c.x, along, b.zw));
  const plan = mix(a.xy, a.zw, c.y.mul(0.5).add(0.5)).add(vec2(dir.y.negate(), dir.x).mul(c.x).mul(b.x).mul(0.55));
  const p = vec3(plan.x, 0.12, plan.y), P = varying(p);
  const node = Fn(() => {
    const lane = abs(uv.x).sub(0.4), blur = min(fwidth(uv.x), 1);
    const beam = exp(lane.mul(lane).mul(-35).div(blur.mul(4).add(1))).div(blur.mul(1.6).add(1));
    const queue = hash12(floor(P.xz.div(26))).toVar();
    // Up close: soft pools of light that drive along, two lanes each way.
    const row = floor(uv.x.mul(2.5).add(9)), run = uv.y.sub(U.time.mul(uv.x.sign()).mul(hash12(vec2(row, 3)).mul(5).add(7))).div(13).add(hash12(vec2(row, 8)).mul(5)).toVar();
    const gap = fract(run).sub(hash12(vec2(floor(run), row)).mul(0.4).add(0.3)), side = fract(uv.x.mul(2.5).add(9)).sub(0.5);
    const close = exp(gap.mul(gap).mul(-26)).mul(exp(side.mul(side).mul(-11))).mul(step(0.52, hash12(vec2(floor(run), row.add(20))))).mul(0.6);
    const car = mix(close, 0.56, smoothstep(1.5, 5, fwidth(uv.y))).toVar();
    const light = mix(vec3(1.6, 0.012, 0.004), vec3(1.1, 1.09, 1.04), smoothstep(-0.18, 0.18, uv.x));
    const seen = mix(light, vec3(1.05, 0.72, 0.38), smoothstep(0.2, 1.3, blur.mul(1.6))); // from far away the two colours mix to amber
    const streak = beam.mul(queue.mul(2.7).add(0.14)).mul(car.mul(car).mul(2.4).add(mix(0.05, 0.18, smoothstep(1.5, 5, fwidth(uv.y)))));
    const asphalt = vec3(1, 0.63, 0.27).mul(car.mul(0.15).add(mix(0.022, 0.05, smoothstep(1.5, 5, fwidth(uv.y))))).add(seen.mul(streak));
    return vec4(asphalt.mul(uv.z).mul(uv.w).mul(smoothstep(2300, 900, length(P.xz)).mul(0.75).add(0.25)).mul(exp(length(P.sub(U.camPos)).div(-5300))), 1);
  })();
  const mat = additive(project(p), node);
  mat.depthTest = true;
  return mesh(instanced(segments.length, { aEnds: new Float32Array(ends), aRoad: new Float32Array(params) }), mat, 4);
}

// Street lamps and traffic: points with a floor size in pixels, hidden by buildings.
function lights(streets, lampCount, carCount, beacons) {
  const s = new Float32Array(streets), n = s.length / 6, random = rng(88), L = [], near = [];
  for (let i = 0; i < n; i++) {
    const [x0, z0, x1, z1, w, type] = s.subarray(i * 6, i * 6 + 6), l = Math.hypot(x1 - x0, z1 - z0);
    if (Math.max(Math.abs(x0), Math.abs(z0)) > 2600) continue;
    const park = z0 > 40 && x0 > -400 && x0 < 410;
    if (!park && l > 0.5 && w > 6) near.push([x0, z0, x1, z1, w, l]);
    for (let d = random() * 24; d < l; d += park ? 34 : 27) {
      const t = d / l, side = random() < 0.5 ? -1 : 1, nx = -(z1 - z0) / l, nz = (x1 - x0) / l;
      const offset = side * (park ? 2.6 : w * 0.46);
      L.push([x0 + (x1 - x0) * t + nx * offset, park ? 5.5 : 8.5, z0 + (z1 - z0) * t + nz * offset, park ? 4.5 : type === 2 ? 1.2 : 1]);
    }
  }
  L.sort((p, q) => Math.hypot(p[0], p[2]) - Math.hypot(q[0], q[2]));
  const c = positionGeometry.xy, point = (p, size, minPx, light) => {
    const v = cameraViewMatrix.mul(vec4(p, 1)), z = v.z.negate();
    const real = size.mul(U.proj.y).mul(U.res.y).mul(0.5).div(max(z, 1)), px = max(real, U.res.y.div(1080).mul(minPx));
    const clip = cameraProjectionMatrix.mul(v), at = clip.add(vec4(c.mul(px).mul(2).div(U.res).mul(clip.w), 0, 0));
    const fog = exp(length(p.sub(U.camPos)).div(-3300)), uv = varying(c), col = varying(light.mul(real.div(px).pow(1.3)).mul(fog).mul(step(1, z)));
    const m = additive(at, vec4(col.mul(max(exp(dot(uv, uv).mul(-4)).sub(0.018), 0)), 1));
    m.depthTest = true;
    return m;
  };
  const lamps = Math.min(lampCount, L.length), A = new Float32Array(L.slice(0, lamps).flat());
  const a = attribute('aA', 'vec4');
  const lamp = mesh(instanced(lamps, { aA: A }), point(a.xyz, float(1.5), 1.25, mix(SODIUM, LED, hash12(a.xz)).mul(a.w).mul(1.5)), 5);

  const B = new Float32Array(carCount * 4), D = new Float32Array(carCount * 4);
  for (let i = 0; i < carCount; i++) {
    let pick; do { pick = near[Math.floor(random() * near.length)]; } while (random() * 90 > pick[5]); // traffic follows street length
    const [x0, z0, x1, z1, w, l] = pick, flip = random() < 0.5, lane = random.range(0.08, 0.3) * w;
    const nx = -(z1 - z0) / l * lane, nz = (x1 - x0) / l * lane;
    const p = flip ? [x1 - nx, z1 - nz, x0 - nx, z0 - nz] : [x0 + nx, z0 + nz, x1 + nx, z1 + nz];
    B.set(p, i * 4);
    D.set([random(), random.range(5, 13) / l, random(), 0], i * 4);
  }
  const b = attribute('aB', 'vec4'), d = attribute('aD', 'vec4');
  const go = b.zw.sub(b.xy), at = b.xy.add(go.mul(fract(d.x.add(d.y.mul(U.time)))));
  const p = vec3(at.x, 0.9, at.y), facing = dot(normalize(go), normalize(U.camPos.xz.sub(at)));
  const beam = mix(vec3(5.5, 0.07, 0.015), vec3(8, 7.6, 7.2), smoothstep(-0.05, 0.25, facing));
  const cars = mesh(instanced(carCount, { aB: B, aD: D }), point(p, float(1.55), 1.25, beam), 5);
  const red = mesh(instanced(beacons.length, { aA: new Float32Array(beacons.flat()) }), point(a.xyz, float(2.4), 2.3, vec3(12, 0.055, 0.018)), 5);
  return [lanes(near), lamp, cars, red];
}

// Our building: brick with real window openings, so the last hundred metres have depth.
function home(brick, noise) {
  const col = 4.3, storey = 3.4, X = hero.width / 2, W = 1.32, sill = 0.55, head = 2.58, boxes = [];
  const add = (x0, x1, y0, y1, z0, z1, tag) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    g.setAttribute('aTag', new THREE.BufferAttribute(new Float32Array(24).fill(tag), 1));
    boxes.push(g);
  };
  const floors = Math.floor(hero.height / storey);
  for (let c = -2; c <= 2; c++) {
    add(c * col + W, c === 2 ? X : (c + 1) * col - W, 0, floors * storey, -0.4, 0, 0);
    if (c === -2) add(-X, c * col - W, 0, floors * storey, -0.4, 0, 0);
    for (let f = 0; f <= floors; f++) {
      const y = f * storey, x0 = c * col - W, x1 = c * col + W;
      add(x0, x1, f ? y - (storey - head) : 0, Math.min(y + sill, floors * storey + 0.6), -0.4, 0, 0);
      if (f === floors) continue;
      add(x0 - 0.12, x1 + 0.12, y + sill - 0.12, y + sill, -0.1, 0.14, 1); // stone sill
      add(x0 - 0.1, x1 + 0.1, y + head, y + head + 0.16, -0.05, 0.07, 1); // lintel
      for (const [a, b] of [[x0, x0 + 0.06], [x1 - 0.06, x1]]) add(a, b, y + sill, y + head, -0.3, -0.22, 2);
      for (const h of [sill, head - 0.06]) add(x0, x1, y + h, y + h + 0.06, -0.3, -0.22, 2);
      const mine = c === 0 && Math.abs(y - FLOOR) < 0.1;
      if (!mine) {
        add(c * col - 0.03, c * col + 0.03, y + sill, y + head, -0.3, -0.22, 2);
        add(x0, x1, y + sill, y + head, -0.29, -0.28, 3);
      }
    }
  }
  add(-X - 0.25, X + 0.25, floors * storey + 0.6, floors * storey + 1.1, -0.6, 0.35, 1); // cornice
  add(-X, X, 0, floors * storey + 0.4, -hero.depth, -hero.depth + 0.3, 0);
  for (const s of [-1, 1]) add(s < 0 ? -X : X - 0.2, s < 0 ? -X + 0.2 : X, 0, floors * storey + 0.4, -hero.depth, -0.2, 0);
  add(-X, X, floors * storey, floors * storey + 0.3, -hero.depth, -0.4, 4);
  const count = boxes.reduce((n, g) => n + g.getAttribute('position').count, 0), g = new THREE.BufferGeometry(), index = [];
  const buffers = { position: 3, normal: 3, aTag: 1 };
  for (const [name, size] of Object.entries(buffers)) {
    const out = new Float32Array(count * size); let o = 0;
    for (const b of boxes) { out.set(b.getAttribute(name).array, o); o += b.getAttribute(name).array.length; }
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  boxes.reduce((o, b) => { for (const i of b.index.array) index.push(i + o); return o + b.getAttribute('position').count; }, 0);
  g.setIndex(index);

  const P = varying(positionGeometry), N = varying(normalGeometry), T = varying(attribute('aTag', 'float'));
  const node = Fn(() => {
    const uv = mix(P.xy, P.zy, step(0.5, abs(N.x))).div(1.9);
    const tex = texture(brick, uv).rgb, grime = texture3D(noise, P.mul(0.16)).level(0).r;
    const stone = vec3(0.44, 0.4, 0.35).mul(grime.mul(0.5).add(0.7));
    const albedo = mix(tex.mul(grime.mul(0.7).add(0.45)), stone, step(0.5, T).mul(step(T, 1.5))).toVar();
    albedo.assign(mix(albedo, vec3(0.02), step(1.5, T).mul(step(T, 2.5))));
    const street = SODIUM.mul(exp(P.y.div(-15)).mul(0.5).add(0.02)).mul(max(N.y.mul(-0.4).add(0.75), 0.2));
    const moon = vec3(0.5, 0.65, 1).mul(max(dot(N, normalize(vec3(0.5, 0.45, 0.7))), 0)).mul(0.05);
    // Light spilling out of each lit window onto its own reveal and sill.
    const cell = vec2(floor(P.x.div(col).add(0.5)), floor(P.y.div(storey).add(0.03))).toVar(), k = hash12(cell.add(3.3)).toVar();
    const mine = step(abs(cell.x), 0.1).mul(step(abs(cell.y.sub(FLOOR / storey)), 0.1)).toVar();
    const lit = max(step(k, 0.1), mine).toVar(), hue = mix(mix(vec3(1, 0.56, 0.26), vec3(1, 0.78, 0.5), k.mul(9)), vec3(0.5, 0.42, 1), mine);
    const reveal = smoothstep(0.02, -0.25, P.z).mul(smoothstep(-0.45, -0.38, P.z));
    const inside = step(2.5, T).mul(step(T, 3.5)).toVar(), h = fract(P.y.div(storey)).toVar();
    const curtain = smoothstep(0.55, 0.95, abs(fract(P.x.div(col).add(0.5)).sub(0.5)).mul(3.3).add(texture3D(noise, vec3(P.x.mul(0.9), k, 0.3)).level(0).g.mul(0.14)));
    const roomGlow = hue.mul(smoothstep(0.1, 0.8, h).mul(0.8).add(0.25)).mul(curtain.mul(0.72).oneMinus()).mul(k.mul(5).add(0.3)).mul(step(k, 0.1));
    const pane = roomGlow.mul(1.5).add(vec3(0.0035, 0.004, 0.007));
    const col3 = mix(albedo.mul(street.add(moon).add(hue.mul(lit).mul(reveal).mul(0.8).add(hue.mul(mine).mul(exp(length(P.xy.sub(vec2(0, FLOOR + 1.55)).div(vec2(1.5, 1))).mul(-1.1))).mul(0.35)))), pane, inside);
    return vec4(haze(col3, P), depthOf(P));
  })();
  // The pane: a faint reflection of the skyline that dissolves as we pass through it.
  const sheet = new THREE.PlaneGeometry(W * 2, head - sill);
  sheet.translate(0, FLOOR + (head + sill) / 2, -0.24);
  const G = varying(positionGeometry), gap = U.camPos.z.add(0.24);
  const sheen = smoothstep(0.35, 0, abs(G.x.add(G.y.sub(FLOOR).mul(0.45)).sub(1.0))).mul(0.016).add(0.005);
  const glass = additive(project(positionGeometry), vec4(vec3(0.55, 0.62, 1).mul(sheen).mul(1.3).mul(smoothstep(0.3, 2.2, gap)).mul(smoothstep(40, 12, gap)), 1));
  glass.depthTest = true;
  // From across the park, the one violet window needs a little halo to be found.
  const halo = new THREE.PlaneGeometry(26, 26);
  halo.translate(0, FLOOR + 1.6, 0.3);
  const e = varying(positionGeometry.xy.sub(vec2(0, FLOOR + 1.6)).div(13)), r2 = dot(e, e);
  const beacon = additive(project(positionGeometry), vec4(vec3(0.38, 0.3, 0.92).mul(exp(r2.mul(-60)).mul(0.6).add(exp(r2.mul(-9)).mul(0.05)).mul(smoothstep(1, 0.6, r2))).mul(smoothstep(80, 200, gap)).mul(smoothstep(900, 300, gap)), 1));
  beacon.depthTest = true;
  return [mesh(g, surface(project(positionGeometry), node), 1), mesh(sheet, glass, 6), mesh(halo, beacon, 6)];
}

export function city(data, Q, noise) {
  const buildings = facades(data.buildings, data.glow, noise);
  buildings.geometry.setDrawRange(0, Math.floor(buildings.userData.indices * Q.buildings / 3) * 3);
  const beacons = [], roofs = rooftops(data.buildings, beacons), park = parkMap(data.streets);
  return { sky: sky(), ground: ground(data.glow, noise, park.map), buildings, roofs, trees: trees(Q.trees, park, noise),
    lights: lights(data.streets, Q.lamps, Q.cars, beacons), home: home(data.brick, noise) };
}
