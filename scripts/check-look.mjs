// Did the scene change? Draws moments again and compares them with the frames of an earlier render.
// node scripts/check-look.mjs <folder with 00000.png ...>
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { open } from './browser.mjs';
const frames = process.argv[2], out = 'review/tmp/look';
mkdirSync(out, { recursive: true });
const { page, errors, close } = await open({ width: 1920, height: 1080 });
try {
  await page.evaluate(async () => { await window.capture.ready; await window.capture.setup('loop', { width: 1920, height: 1080 }); });
  for (const i of [0, 72, 92, 138, 210, 246, 312, 384, 460, 510, 570, 645, 672, 696, 756, 810, 864, 900, 930, 959]) {
    await page.evaluate(t => window.capture.renderFrame(t), i / 60);
    const f = `${out}/${i}.png`;
    writeFileSync(f, await page.screenshot({ scale: 'css' }));
    const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', `${frames}/${String(i).padStart(5, '0')}.png`, '-i', f, '-filter_complex', '[0][1]blend=all_mode=difference,signalstats,metadata=print:file=-', '-f', 'null', '-'], { encoding: 'utf8' });
    console.log(`t=${(i / 60).toFixed(2)} max difference ${['Y', 'U', 'V'].map(c => new RegExp(`${c}MAX=([\\d.]+)`).exec(r.stdout)?.[1]).join('/')}`);
  }
  console.log('errors', errors);
} finally { await close(); }
