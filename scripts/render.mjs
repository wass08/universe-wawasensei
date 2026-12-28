#!/usr/bin/env node
// Frame-by-frame capture: headless Chrome (WebGPU) -> PNG frames -> ffmpeg.
// npm run render -- --shot <id> [--res 1920x1080] [--fps 60] [--duration s] [--param key=value]... [--name label] [--png]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { open, root } from './browser.mjs';

const manifest = JSON.parse(await readFile(join(root, 'capture.json'), 'utf8'));
const { values } = parseArgs({ options: {
  shot: { type: 'string', default: 'loop' }, res: { type: 'string', default: '1920x1080' }, fps: { type: 'string', default: String(manifest.fps) },
  duration: { type: 'string' }, param: { type: 'string', multiple: true, default: [] }, name: { type: 'string' }, png: { type: 'boolean' },
} });
const shot = manifest.shots.find(s => s.id === values.shot);
assert.ok(shot, `--shot must be one of: ${manifest.shots.map(s => s.id).join(', ')}`);
assert.match(values.res, /^\d+x\d+$/, '--res expects WIDTHxHEIGHT');
const [width, height] = values.res.split('x').map(Number), fps = Number(values.fps);
assert.ok(width % 2 === 0 && height % 2 === 0, 'width and height must be even');
const count = Math.round(fps * Number(values.duration ?? shot.duration));
const params = { width, height };
for (const p of values.param) { const i = p.indexOf('='); params[p.slice(0, i)] = JSON.parse(p.slice(i + 1)); }

const name = values.name ?? `${shot.id}-${values.res}-${fps}`, out = join(root, 'captures', shot.id), frames = join(out, `${name}-frames`);
await rm(frames, { recursive: true, force: true });
await mkdir(frames, { recursive: true });
const { page, errors, close } = await open({ width, height });
try {
  await page.evaluate(async ([id, params]) => { await window.capture.ready; await window.capture.setup(id, params); }, [shot.id, params]);
  assert.equal(await page.getAttribute('#app', 'data-backend'), 'webgpu');
  // The prompt is HTML on top of the canvas, so frames are page screenshots.
  const grab = async t => { await page.evaluate(t => window.capture.renderFrame(t), t); return page.screenshot({ scale: 'css' }); };
  const hash = b => createHash('sha256').update(b).digest('hex');
  const checks = [0, 0.33, 0.55, 0.8].map(f => Math.floor(f * count)), seen = {};
  for (let i = 0; i < count; i++) {
    const png = await grab(i / fps);
    if (checks.includes(i)) seen[i] = hash(png);
    await writeFile(join(frames, `${String(i).padStart(5, '0')}.png`), png);
    if (i % 60 === 0) console.error(`${i}/${count}`);
  }
  for (const i of checks.reverse()) assert.equal(hash(await grab(i / fps)), seen[i], `frame ${i} changed when drawn again`);
  assert.deepEqual(errors, []);
  const video = join(out, `${name}.mp4`);
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(fps), '-i', join(frames, '%05d.png'), '-vf', 'scale=out_color_matrix=bt709:out_range=tv',
    '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', `${video}.tmp.mp4`], { stdio: 'inherit' });
  assert.equal(r.status, 0, 'ffmpeg failed');
  await rename(`${video}.tmp.mp4`, video);
  console.log(JSON.stringify({ shot: shot.id, frames: count, fps, res: values.res, repeatedFrames: 'identical', video, png: values.png ? frames : undefined }));
} finally {
  await close();
  if (!values.png) await rm(frames, { recursive: true, force: true });
}
