// GPU cost per phase, then the live page over one full loop. node scripts/check-live.mjs [url]
import { open } from './browser.mjs';

const url = process.argv[2];
for (const [width, height, qs] of [[1920, 1080, ''], [2560, 1440, ''], [3456, 2160, ''], [588, 1278, '&q=low']]) {
  const { page, errors, close } = await open({ width, height, url, search: `?capture${qs}` });
  try {
    const ms = await page.evaluate(async ([width, height]) => {
      await window.capture.ready; await window.capture.setup('loop', { width, height });
      const out = {};
      for (const t of [1, 2.3, 2.6, 3, 3.5, 4.1, 5, 6.4, 7.6, 8.5, 9.6, 10.6, 11.2, 11.6, 12.6, 13.4, 14, 14.7, 15.3]) {
        const s = performance.now();
        for (let i = 0; i < 12; i++) await window.capture.renderFrame(t + i / 60);
        out[t] = +((performance.now() - s) / 12).toFixed(1);
      }
      return out;
    }, [width, height]);
    console.log(`${width}x${height}${qs}`, 'ms per frame at t:', JSON.stringify(ms), errors);
  } finally { await close(); }
}

const { page, errors, close } = await open({ width: 1280, height: 720, url, search: '' });
try {
  const t0 = Date.now();
  await page.waitForSelector('#app[data-ready="true"]');
  const loaded = Date.now() - t0;
  const log = await page.evaluate(() => new Promise(done => {
    const app = document.querySelector('#app'), prompt = document.querySelector('#prompt'), start = performance.now();
    let last = start, wraps = 0, prev = 0, frames = 0, worst = 0, after = null;
    const tick = now => {
      const t = Number(app.dataset.time ?? 0);
      frames++; worst = Math.max(worst, now - last); last = now;
      if (t < prev) { wraps++; after = { t, visible: getComputedStyle(prompt).visibility, opacity: prompt.style.opacity }; }
      prev = t;
      if (now - start > 18500) done({ frames, fps: +(frames / (now - start) * 1000).toFixed(1), worstGapMs: +worst.toFixed(0), wraps, after });
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
  await page.waitForTimeout(3000);
  await page.click('[data-testid="stage"]');
  await page.waitForTimeout(150);
  console.log('live', JSON.stringify({ loadedMs: loaded, ...log, restartedAt: await page.getAttribute('#app', 'data-time') }), errors);
} finally { await close(); }
