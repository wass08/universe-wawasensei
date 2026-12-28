// Downloads Poly Haven models and textures (CC0) into public/room. node scripts/fetch-room.mjs
import { mkdir, writeFile, access } from 'node:fs/promises';
import { dirname } from 'node:path';

const out = new URL('../public/room/', import.meta.url).pathname;
const save = async (url, path) => {
  try { await access(path); return; } catch {}
  await mkdir(dirname(path), { recursive: true });
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  await writeFile(path, Buffer.from(await r.arrayBuffer()));
};
const files = async id => (await fetch(`https://api.polyhaven.com/files/${id}`)).json();

for (const id of ['potted_plant_01', 'desk_lamp_arm_01']) {
  const g = (await files(id)).gltf?.['1k']?.gltf;
  if (!g) { console.log(id, 'not available as glTF'); continue; }
  await save(g.url, `${out}${id}/${id}.gltf`);
  for (const [p, f] of Object.entries(g.include)) await save(f.url, `${out}${id}/${p}`);
  console.log(id, Math.round((g.size + Object.values(g.include).reduce((a, f) => a + f.size, 0)) / 1024), 'KB');
}
for (const id of ['herringbone_parquet', 'beige_wall_001', 'red_brick_03']) {
  const f = await files(id);
  for (const map of ['Diffuse', 'nor_gl']) if (f[map] && !(id === 'red_brick_03' && map === 'nor_gl')) await save(f[map]['1k'].jpg.url, `${out}textures/${id}_${map}.jpg`);
  console.log(id, Object.keys(f).join(' '));
}
