import * as THREE from 'three/webgpu';

// Downloads everything first, with real progress, then hands the bytes to the three.js loaders as blob URLs.
const model = (id, maps) => [`${id}.gltf`, `${id}.bin`, ...maps.map(m => `textures/${id}_${m}_1k.jpg`)].map(f => `/room/${id}/${f}`);
export const filesFor = earth => [
  `/earth/day_${earth}.jpg`, `/earth/night_${earth}.jpg`, '/earth/day_ny.jpg', '/earth/night_ny.jpg', '/earth/relief_water_clouds_4k.jpg',
  '/city/streetlight.jpg', '/city/buildings.bin', '/city/streets.bin', '/space/tarantula_starless.jpg', '/room/person.bin',
  ...['red_brick_03_Diffuse', 'herringbone_parquet_Diffuse', 'herringbone_parquet_nor_gl', 'beige_wall_001_Diffuse', 'beige_wall_001_nor_gl'].map(f => `/room/textures/${f}.jpg`),
  ...model('potted_plant_01', ['leaves_diff', 'leaves_nor_gl', 'leaves_rough', 'pot_diff', 'pot_nor_gl', 'pot_rough']),
  ...model('desk_lamp_arm_01', ['arm', 'diff', 'nor_gl']),
];

const SIZES = __SIZES__; // bytes per file, filled in by vite.config.js
const zipped = import.meta.env.PROD && 'DecompressionStream' in globalThis; // the build adds a .binz (gzip) next to every .bin
const blobs = new Map();

async function get(path, count) {
  const small = zipped && path.endsWith('.bin'), url = small ? `${path}z` : path;
  for (let attempt = 0; ; attempt++) {
    let got = 0;
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      const chunks = [];
      for (const reader = r.body.getReader(); ;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); got += value.length; count(value.length);
      }
      const blob = new Blob(chunks, { type: r.headers.get('content-type') ?? '' });
      return small ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob() : blob;
    } catch (e) {
      count(-got);
      if (attempt === 1) throw Object.assign(new Error(`Download failed: ${url}`, { cause: e }), { kind: 'network' });
      await new Promise(r => setTimeout(r, 800));
    }
  }
}

export async function download(paths, progress) {
  const total = paths.reduce((n, p) => n + (SIZES[p] ?? 0), 0);
  let loaded = 0;
  await Promise.all(paths.map(async p => {
    blobs.set(p, URL.createObjectURL(await get(p, n => { loaded += n; progress(Math.min(loaded / total, 1)); })));
  }));
  THREE.DefaultLoadingManager.setURLModifier(url => blobs.get(url) ?? url);
}
export const bytes = async path => (await fetch(blobs.get(path) ?? path)).arrayBuffer();
export function release() {
  THREE.DefaultLoadingManager.setURLModifier(undefined);
  for (const url of blobs.values()) URL.revokeObjectURL(url);
  blobs.clear();
}
