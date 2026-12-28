import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import {
  attribute, cameraWorldMatrix, output, positionWorld, positionLocal, normalLocal, normalWorld, uv, vec2, vec3, vec4, float, abs, clamp, cos, dot, exp, length, max, mix, pow, sin, smoothstep, step, texture, texture3D, varying, bumpMap, positionViewDirection,
} from 'three/tsl';
import { U } from './uniforms.js';
import { bytes } from './files.js';
import { paintPrompt } from './prompt.js';
import { drawEditor } from './editor.js';
import { rng } from './random.js';
import { additive } from './particles.js';
import { depthOf } from './city.js';
import { FLOOR, SCREEN, frameRect } from './timeline.js';

// Every material writes its distance from the camera in alpha, for the lens.
const lens = m => { m.outputNode = vec4(output.rgb, depthOf(positionWorld)); return m; };
const std = p => lens(new THREE.MeshStandardNodeMaterial(p));
const glow = (node, k = 1) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = node.mul(k); return lens(m); };

const PURPLE = 0x6a55ff, D = 2.0; // D: half width of the room

function uiCanvas(w, h, draw) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const FONT = "'JetBrains Mono', monospace";

// The side screen: an AI chat next to the code it is writing.
const editor = () => uiCanvas(1280, 800, (g, w, h) => drawEditor(g, w, h, FONT));

export async function room(Q, noise) {
  THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init());
  const group = new THREE.Group(), textures = new THREE.TextureLoader(), models = new GLTFLoader();
  group.position.y = FLOOR;
  const map = async (name, repeat, color) => {
    const t = await textures.loadAsync(`/room/textures/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const put = (geometry, material, x = 0, y = 0, z = 0, ry = 0, parent = group) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d, r = 0) => (r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d));

  // Shell
  const [wood, woodN, wall, wallN] = await Promise.all([map('herringbone_parquet_Diffuse', [2.2, 2.6], true), map('herringbone_parquet_nor_gl', [2.2, 2.6]), map('beige_wall_001_Diffuse', [1.6, 1.1], true), map('beige_wall_001_nor_gl', [1.6, 1.1])]);
  const plaster = std({ map: wall, normalMap: wallN, color: 0x6d6a78, roughness: 0.92 });
  const plane = (w, h) => new THREE.PlaneGeometry(w, h);
  const floor = put(plane(D * 2, 4.2), std({ map: wood, normalMap: woodN, roughness: 0.94, color: 0x7c6a5c }), 0, 0, -2.35); floor.rotation.x = -Math.PI / 2;
  const ceiling = put(plane(D * 2, 4.2), std({ color: 0x4a4852, roughness: 1 }), 0, 2.86, -2.35); ceiling.rotation.x = Math.PI / 2;
  // Back wall, with the light strip behind the desk painted straight into it.
  const back = std({ map: wall, normalMap: wallN, color: 0x565264, roughness: 0.9 });
  const q = positionWorld.sub(vec3(0, FLOOR, 0));
  const strip = exp(abs(q.y.sub(0.93)).mul(-3.3)).mul(smoothstep(1.35, 0.55, abs(q.x))).add(exp(length(q.xy.sub(vec2(0, 1.2)).div(vec2(1.25, 1))).mul(-2.6)).mul(0.85));
  back.emissiveNode = mix(vec3(0.16, 0.085, 0.62), vec3(0.5, 0.3, 1), smoothstep(0.35, 1, strip)).mul(pow(strip, 1.5)).mul(texture(wall, uv().mul(vec2(1.6, 1.1))).r.mul(0.6).add(0.5)).mul(0.58);
  put(plane(D * 2, 2.86), back, 0, 1.43, -4.36);
  for (const s of [-1, 1]) put(plane(4.2, 2.86), plaster, s * D, 1.43, -2.35, -s * Math.PI / 2);
  // The inside of the window wall, and curtains.
  for (const s of [-1, 1]) put(box(0.7, 2.86, 0.02), plaster, s * 1.67, 1.43, -0.41);
  put(box(2.7, 0.55, 0.02), plaster, 0, 0.275, -0.41);
  const cloth = std({ color: 0x3c3946, roughness: 1, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(0.62, 2.7, 60, 8), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, Math.sin(x * 58 + Math.sin(y * 1.3) * 0.7) * (0.032 - y * 0.006) + Math.sin(x * 23) * 0.014); }
    g.computeVertexNormals();
    put(g, cloth, s * 1.33, 1.42, -0.52);
  }

  // Desk
  const oak = std({ color: 0x33261f, roughness: 0.82 }), black = std({ color: 0x0c0c10, roughness: 0.45, metalness: 0.2 }), steel = std({ color: 0x1a1a20, roughness: 0.35, metalness: 0.8 });

  put(box(2.15, 0.035, 0.82, 0.008), oak, 0, 0.735, -3.86);
  for (const s of [-1, 1]) { put(box(0.05, 0.72, 0.05), steel, s * 0.98, 0.36, -3.5); put(box(0.05, 0.72, 0.05), steel, s * 0.98, 0.36, -4.2); }

  // Main monitor. Its picture is the page itself: black, a chevron, a cursor.
  const bezel = 0.011;
  put(box(SCREEN.w + bezel * 2, SCREEN.h + bezel * 2, 0.022, 0.008), black, 0, 1.2, SCREEN.z - 0.0125);
  put(box(0.24, 0.24, 0.035, 0.01), black, 0, 1.16, SCREEN.z - 0.04);
  put(box(0.055, 0.42, 0.03, 0.008), steel, 0, 0.96, SCREEN.z - 0.06); put(box(0.27, 0.012, 0.2, 0.005), steel, 0, 0.758, SCREEN.z - 0.04);
  const page = { canvas: document.createElement('canvas'), aspect: 0 };
  page.canvas.width = 2560; page.canvas.height = 1440;
  page.texture = new THREE.CanvasTexture(page.canvas); page.texture.colorSpace = THREE.SRGBColorSpace; page.texture.anisotropy = 16;
  const ink = texture(page.texture, uv());
  const at = uv(), k = U.caretBox, caret = step(k.x, at.x).mul(step(at.x, k.z)).mul(step(k.y, at.y)).mul(step(at.y, k.w)).mul(U.caret);
  const glass = mix(ink.rgb, vec3(0.9), caret).mul(1.15).mul(U.text);
  const fresnel = pow(float(1).sub(clamp(dot(normalWorld, positionViewDirection.transformDirection ? positionViewDirection : positionViewDirection), 0, 1)), 3);
  put(plane(SCREEN.w, SCREEN.h), glow(glass.add(vec3(0.0042, 0.0042, 0.0062).add(vec3(0.02, 0.018, 0.03).mul(fresnel)).mul(U.glass))), 0, 1.2, SCREEN.z).castShadow = false;

  // Side screen with the chat and the code, and a laptop on the left.
  const code = editor(), side = new THREE.Group();
  side.position.set(0.83, 1.13, -3.82); side.rotation.y = -0.52; group.add(side);
  put(box(0.6, 0.385, 0.02, 0.008), black, 0, 0, -0.0115, 0, side); put(box(0.05, 0.3, 0.03, 0.006), steel, 0, -0.22, -0.045, 0, side); put(box(0.24, 0.012, 0.18, 0.005), steel, 0, -0.372, -0.03, 0, side);
  put(plane(0.58, 0.3625), glow(texture(code, uv()).rgb, 0.85), 0, 0, 0, 0, side).castShadow = false;
  const laptop = new THREE.Group(); laptop.position.set(-0.76, 0.755, -3.72); laptop.rotation.y = 0.42; group.add(laptop);
  put(box(0.33, 0.014, 0.23, 0.005), steel, 0, 0.007, 0, 0, laptop);
  const lid = new THREE.Group(); lid.position.set(0, 0.012, -0.115); lid.rotation.x = -0.3; laptop.add(lid);
  put(box(0.33, 0.215, 0.007, 0.003), steel, 0, 0.108, -0.004, 0, lid);
  const crop = uv().mul(vec2(0.62, 0.7)).add(vec2(0.02, 0.2));
  put(plane(0.315, 0.2), glow(texture(code, crop).rgb, 0.6), 0, 0.108, 0.0006, 0, lid).castShadow = false;

  // Keyboard, mouse, mug
  put(box(0.42, 0.018, 0.14, 0.006), black, 0, 0.761, -3.585);
  const keys = new THREE.InstancedMesh(new RoundedBoxGeometry(0.0165, 0.009, 0.0165, 2, 0.003), std({ color: 0x24242c, roughness: 0.6, emissive: PURPLE, emissiveIntensity: 0.05 }), 14 * 5), M = new THREE.Matrix4();
  for (let i = 0; i < 70; i++) keys.setMatrixAt(i, M.makeTranslation((i % 14 - 6.5) * 0.0285, 0.775, -3.641 + Math.floor(i / 14) * 0.0268));
  keys.frustumCulled = false; group.add(keys);
  put(new THREE.SphereGeometry(1, 24, 16), black, 0.31, 0.757, -3.56).scale.set(0.031, 0.026, 0.054);
  const mug = std({ color: 0xb8b2a8, roughness: 0.35, side: THREE.DoubleSide });
  put(new THREE.LatheGeometry([[0, 0], [0.036, 0], [0.04, 0.006], [0.041, 0.095], [0.0375, 0.095], [0.036, 0.012]].map(p => new THREE.Vector2(...p)), 40), mug, -0.42, 0.753, -3.62);
  put(new THREE.TorusGeometry(0.024, 0.0055, 10, 24), mug, -0.463, 0.803, -3.62);

  // Chair: low mesh back, so the hoodie stays visible.
  const chair = new THREE.Group(); chair.position.set(0.0, 0, -2.86); chair.rotation.y = 0.06; group.add(chair);
  const mesh3 = std({ color: 0x121218, roughness: 0.85 });
  const curved = new RoundedBoxGeometry(0.46, 0.4, 0.035, 6, 0.016), cp = curved.getAttribute('position');
  const bend = new THREE.PlaneGeometry(0.43, 0.37, 24, 16), bp = bend.getAttribute('position');
  for (const p of [cp, bp]) for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) - x * x * 0.75 - y * y * 0.25); }
  curved.computeVertexNormals();
  put(curved, mesh3, 0, 0.69, 0.215, 0, chair);
  put(box(0.07, 0.4, 0.035, 0.012), steel, 0, 0.5, 0.235, 0, chair);
  put(box(0.5, 0.075, 0.48, 0.034), mesh3, 0, 0.455, -0.03, 0, chair);
  put(new THREE.CylinderGeometry(0.028, 0.028, 0.34, 20), steel, 0, 0.25, 0, 0, chair);
  for (let i = 0; i < 5; i++) { const a = i * 1.2566; const leg = put(box(0.3, 0.028, 0.045, 0.01), steel, Math.cos(a) * 0.15, 0.09, -Math.sin(a) * 0.15, a, chair); leg.rotation.z = -0.05; put(new THREE.SphereGeometry(0.029, 16, 12), black, Math.cos(a) * 0.29, 0.03, -Math.sin(a) * 0.29, 0, chair); }
  for (const s of [-1, 1]) { put(box(0.055, 0.025, 0.24, 0.011), mesh3, s * 0.3, 0.68, -0.02, 0, chair); put(box(0.025, 0.24, 0.05, 0.008), steel, s * 0.3, 0.56, 0.0, 0, chair); }

  group.add(await somebody(noise, Q));

  // Poly Haven props (CC0)
  const prop = async (id, x, y, z, ry, s) => {
    const { scene } = await models.loadAsync(`/room/${id}/${id}.gltf`);
    scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; lens(o.material); } });
    scene.position.set(x, y, z); scene.rotation.y = ry; scene.scale.setScalar(s);
    group.add(scene);
    return scene;
  };
  await Promise.all([
    prop('potted_plant_01', -1.55, 0, -3.95, 0.6, 1.0),
    prop('desk_lamp_arm_01', -0.98, 0.753, -4.02, 0.9, 0.85).then(s => s.traverse(o => { if (o.isMesh) { o.material.map = null; o.material.color.set(0x24242a); } })),
  ]);

  // Light. The strip behind the monitor, the side screen, a warm lamp, and the city through the window.
  const area = (color, power, w, h, from, to) => { const l = new THREE.RectAreaLight(color, power, w, h); l.position.set(...from); l.lookAt(to[0], to[1] + FLOOR, to[2]); group.add(l); l.updateMatrixWorld(); return l; };
  const aim = (l, to) => { group.updateMatrixWorld(true); l.lookAt(...to); };
  aim(area(PURPLE, 7.5, 1.7, 0.9, [0, 1.45, -4.3], [0, 1, 0]), [0, FLOOR + 1.05, 0]);
  aim(area(0xbcc8ff, 9, 0.56, 0.35, [0.82, 1.13, -3.8], [0, 1, -2.8]), [0.05, FLOOR + 1.1, -2.7]);
  aim(area(0x8b9cff, 0.9, 2.4, 1.9, [0, 1.6, -0.35], [0, 1, -4]), [0, FLOOR + 0.9, -4]);
  const lamp = new THREE.SpotLight(0xffa35c, 5.5, 5, 1.15, 0.8, 2);
  lamp.position.set(-1.1, 1.27, -3.86); lamp.target.position.set(-0.75, 0.2, -3.6); lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.0006; lamp.shadow.radius = 5; lamp.shadow.camera.near = 0.05;
  group.add(lamp, lamp.target);
  const bounce = new THREE.PointLight(0xff9a55, 0.75, 4, 2); bounce.position.set(-1.1, 1.3, -3.7); group.add(bounce);
  group.add(new THREE.HemisphereLight(0x4a4a78, 0x1c120c, 0.55));
  const air = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 14), glow(vec3(1, 0.62, 0.3), 9)); // the bulb
  air.position.copy(lamp.position); air.scale.set(1, 0.6, 1); group.add(air);

  // Draw the page on the monitor from the layout the browser really gives it.
  const measure = app => {
    const f = app.getBoundingClientRect(), aspect = f.width / f.height, r = frameRect(aspect), g = page.canvas.getContext('2d');
    const { width: W, height: H } = page.canvas, sx = r.w / SCREEN.w * W / f.width, sy = r.h / SCREEN.h * H / f.height, ox = (W - f.width * sx) / 2, oy = (H - f.height * sy) / 2;
    g.setTransform(sx, 0, 0, sy, ox, oy);
    const [x, y, w, h] = paintPrompt(g, app.querySelector('#prompt'));
    U.caretBox.value.set((ox + x * sx) / W, 1 - (oy + (y + h) * sy) / H, (ox + (x + w) * sx) / W, 1 - (oy + y * sy) / H);
    page.texture.needsUpdate = true;
  };
  return { group, measure };
}

async function somebody(noise, Q) {
  const buffer = await bytes('/room/person.bin'), [n, m] = new Uint32Array(buffer, 0, 2);
  const g = new THREE.BufferGeometry(), packed = new Int8Array(buffer, 8 + n * 12, n * 4), normal = new Float32Array(n * 3), tag = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) normal[i * 3 + k] = packed[i * 4 + k] / 127;
    tag[i * 2] = packed[i * 4 + 3] >> 4; tag[i * 2 + 1] = (packed[i * 4 + 3] & 15) / 15;
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buffer, 8, n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('aTag', new THREE.BufferAttribute(tag, 2));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer, 8 + n * 16, m), 1));
  // Colour per part, softened over the seams by the interpolated tag.
  const id = varying(attribute('aTag', 'vec2')), is = k => smoothstep(0.5, 0.3, abs(id.x.sub(k))), ao = id.y.mul(0.85).oneMinus();
  const weave = texture3D(noise, positionLocal.mul(11)).level(0), hood = vec3(0.036, 0.037, 0.05).mul(weave.b.mul(0.7).add(0.65));
  const mat = std({ roughness: 1 });
  let col = hood;
  for (const [k, c] of [[1, vec3(0.42, 0.24, 0.17)], [2, vec3(0.016, 0.011, 0.009)], [3, vec3(0.5, 0.49, 0.48)], [4, vec3(0.018, 0.022, 0.036)], [5, vec3(0.3)], [6, vec3(0.02)]]) col = mix(col, c, is(k));
  mat.colorNode = col.mul(ao);
  // Cloth fuzz: fibres at grazing angles catch the light of the wall and the lamp.
  const graze = pow(clamp(dot(normalWorld, positionViewDirection.transformDirection(cameraWorldMatrix)), 0, 1).oneMinus(), 2.6);
  mat.emissiveNode = mix(vec3(0.1, 0.055, 0.34), vec3(0.3, 0.15, 0.09), smoothstep(-0.2, -1, normalWorld.x)).mul(graze).mul(smoothstep(-0.5, 0.6, normalWorld.y)).mul(is(0)).mul(ao).mul(0.4);
  mat.roughnessNode = float(0.96).sub(is(1).mul(0.42)).sub(is(2).mul(0.4)).sub(is(3).mul(0.62)).sub(is(6).mul(0.3));
  mat.normalNode = bumpMap(texture3D(noise, positionLocal.mul(23)).level(0).b.mul(0.002).add(texture3D(noise, positionLocal.mul(67)).level(0).b.mul(0.0009)).mul(is(0)));
  // Breathing, a small nod, and fingers that keep typing.
  const breathe = sin(U.time.mul(2.1)).mul(0.003).mul(smoothstep(0.7, 1.05, positionLocal.y));
  const hands = smoothstep(-0.48, -0.6, positionLocal.z).mul(smoothstep(0.7, 0.75, positionLocal.y));
  const tap = max(sin(U.time.mul(23).add(step(0, positionLocal.x).mul(2.4))), 0).mul(0.007).mul(hands);
  mat.positionNode = positionLocal.add(normalLocal.mul(breathe)).add(vec3(sin(U.time.mul(1.3)).mul(0.012).mul(smoothstep(0.6, 1.3, positionLocal.y)), tap, breathe.mul(1.6)));
  const body = new THREE.Mesh(g, mat);
  body.castShadow = body.receiveShadow = true; body.frustumCulled = false;
  const out = new THREE.Group();
  out.position.set(0, 0, -2.92); out.rotation.y = 0.05;
  out.add(body, strands(Q.hair));
  return out;
}

// Loose hair over the sculpted volume: fine curved ribbons that catch the light at the edge.
function strands(count) {
  const r = rng(31), SEG = 6, P = [], N = [], I = [], C = [];
  const c = [0.008, 1.258, -0.1], up = new THREE.Vector3(0, 1, 0), t = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    let d; do { d = r.dir(); } while (d[1] < -0.42 + Math.max(0, -d[2]) * 1.0 || (d[2] < -0.72 && d[1] < 0.55));
    const root = new THREE.Vector3(c[0] + d[0] * 0.088, c[1] + 0.036 + d[1] * 0.108, c[2] + 0.004 + d[2] * 0.103);
    const n = new THREE.Vector3(d[0] / 0.088, d[1] / 0.108, d[2] / 0.103).normalize();
    // Combed down and back from a crown, with some disorder.
    const comb = new THREE.Vector3(d[0] * 0.5 + r.normal() * 0.35, -0.75, 0.45 * Math.sign(d[2] + 0.4) + r.normal() * 0.25).addScaledVector(n, 0.15);
    comb.addScaledVector(n, -comb.dot(n)).normalize();
    const L = r.range(0.018, 0.05) * (d[1] > 0.3 ? 1.3 : 0.62), lift = r.range(0.08, 0.42) * (r() < 0.05 ? 1.5 : 0.75), th = r.range(0.00035, 0.0007), o = P.length / 3, shade = r();
    for (let k = 0; k <= SEG; k++) {
      const s = k / SEG, p = root.clone().addScaledVector(n, lift * L * Math.sin(s * 2.2) * 0.75).addScaledVector(comb, L * s).addScaledVector(up, -L * s * s * 0.2);
      t.copy(comb).addScaledVector(n, lift * (1 - s)).normalize(); w.crossVectors(t, n).normalize().multiplyScalar(th * (1 - s * 0.8));
      P.push(p.x - w.x, p.y - w.y, p.z - w.z, p.x + w.x, p.y + w.y, p.z + w.z); N.push(n.x, n.y, n.z, n.x, n.y, n.z); C.push(shade, shade);
      if (k < SEG) { const a = o + k * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aShade', new THREE.Float32BufferAttribute(C, 1)); g.setIndex(I);
  const m = std({ roughness: 0.6, side: THREE.DoubleSide });
  m.colorNode = mix(vec3(0.014, 0.009, 0.007), vec3(0.075, 0.046, 0.03), attribute('aShade', 'float').pow(2));
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
