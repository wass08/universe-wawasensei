// Does the end of the loop land exactly on its first frame? Compares frames around the loop point.
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { open } from './browser.mjs';

const out = 'review/tmp/loop';
mkdirSync(out, { recursive: true });
for (const [width, height] of [[1920, 1080], [1080, 1350], [1080, 1920], [1080, 1080]]) {
  const { page, errors, close } = await open({ width, height });
  try {
    await page.evaluate(async p => { await window.capture.ready; await window.capture.setup('loop', p); }, { width, height });
    const grab = async t => { await page.evaluate(t => window.capture.renderFrame(t), t); const f = `${out}/${width}x${height}-${t}.png`; writeFileSync(f, await page.screenshot({ scale: 'css' })); return f; };
    const first = await grab(0), rows = [];
    for (const t of [15.52, 15.55, 15.58, 15.6, 15.75, 16, 16 + 1 / 60]) {
      const f = await grab(t), r = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', first, '-i', f, '-filter_complex', '[0][1]blend=all_mode=difference,signalstats,metadata=print:file=-', '-f', 'null', '-'], { encoding: 'utf8' });
      rows.push(`${t.toFixed(3)}s avg ${/YAVG=([\d.]+)/.exec(r.stdout)?.[1]} max ${/YMAX=([\d.]+)/.exec(r.stdout)?.[1]}`);
    }
    console.log(`${width}x${height} difference with frame 0:`, rows.join(' | '), errors);
  } finally { await close(); }
}
