import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

export const U = {
  time: uniform(0),
  u: uniform(0), a: uniform(0), D: uniform(0), aPrev: uniform(0), DPrev: uniform(0),
  heat: uniform(0), spark: uniform(0), flash: uniform(0), plasma: uniform(0), mist: uniform(0), web: uniform(0),
  form: uniform(0), formPrev: uniform(0), heroLight: uniform(0), dive: uniform(0), magnify: uniform(1),
  exposure: uniform(1), grain: uniform(1), frame: uniform(0),
  res: uniform(new THREE.Vector2(1, 1)),
  view: uniform(new THREE.Matrix4()), viewPrev: uniform(new THREE.Matrix4()),
  proj: uniform(new THREE.Vector2(1, 1)), // projection scale x, y
  reproject: uniform(new THREE.Matrix4()), // from this view to the previous one
  camPos: uniform(new THREE.Vector3()),
  camRight: uniform(new THREE.Vector3()), camUp: uniform(new THREE.Vector3()), camFwd: uniform(new THREE.Vector3()),
  // Lens
  zoom: uniform(0), blur: uniform(1), focus: uniform(1), aperture: uniform(0),
  sun: uniform(new THREE.Vector3()), cloud: uniform(0), cloudPhase: uniform(0),
  // Room
  text: uniform(1), caret: uniform(1), caretBox: uniform(new THREE.Vector4()), glass: uniform(1), near: uniform(0),
};
