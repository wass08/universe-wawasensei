// node scripts/stills.mjs <outDir> [WxH] [t,t,...] [shot] : single frames plus a contact sheet.
import { mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { open } from './browser.mjs';

const [out, res = '1920x1080', times = '0,2.5,4.1,6.3,7.4,8.1,8.5,9.5,10.6,11,11.4,12.2,13,13.5,14,14.7,15.2,15.9', shot = 'loop'] = process.argv.slice(2);
const [width, height] = res.split('x').map(Number), ts = times.split(',').map(Number);
await mkdir(out, { recursive: true });
const { page, errors, close } = await open({ width, height, search: `?capture${process.env.QS ?? ''}` });
try {
  const t0 = Date.now();
  await page.evaluate(async ([shot, params]) => { await window.capture.ready; await window.capture.setup(shot, params); }, [shot, { width, height }]);
  const files = [];
  for (const t of ts) {
    await page.evaluate(t => window.capture.renderFrame(t), t);
    files.push(`${out}/t${t.toFixed(2).padStart(5, '0')}.png`);
    await page.screenshot({ path: files.at(-1) });
  }
  // Rough GPU cost at a few of the same moments.
  const cost = await page.evaluate(async ts => {
    const out = {};
    for (const t of ts) {
      const s = performance.now();
      for (let i = 0; i < 8; i++) await window.capture.renderFrame(t + i / 200);
      out[t] = +((performance.now() - s) / 8).toFixed(1);
    }
    return out;
  }, ts);
  console.log('ms per frame', JSON.stringify(cost));
  const cols = Math.min(width > height ? 3 : 6, files.length), w = width > height ? 640 : 320;
  const sheet = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex',
    `${files.map((_, i) => `[${i}:v]scale=${w}:-2[s${i}]`).join(';')};${files.map((_, i) => `[s${i}]`).join('')}concat=n=${files.length}:v=1:a=0,tile=${cols}x${Math.ceil(files.length / cols)}`,
    '-frames:v', '1', `${out}/sheet.png`], { stdio: 'inherit' });
  console.log(JSON.stringify({ backend: await page.getAttribute('#app', 'data-backend'), ms: Date.now() - t0, files: files.length, sheet: sheet.status, errors }, null, 1));
} catch (e) { console.log(String(e.message).slice(0, 1500), errors.map(x => String(x).slice(0, 1500))); process.exitCode = 1; } finally { await close(); }
