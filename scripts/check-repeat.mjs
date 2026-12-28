// Is the prompt window drawn identically every time? node scripts/check-repeat.mjs [extra css]
import { createHash } from 'node:crypto';
import { open } from './browser.mjs';
const css = process.argv[2];
const { page, close } = await open({ width: 1920, height: 1080 });
try {
  await page.evaluate(async () => { await window.capture.ready; await window.capture.setup('loop', { width: 1920, height: 1080 }); });
  if (css) await page.addStyleTag({ content: css });
  const seen = {};
  for (let round = 0; round < 8; round++) for (const t of [0, 1 / 60, 1.2, 1.6, 4, 15.55, 15.8]) {
    await page.evaluate(t => window.capture.renderFrame(t), t);
    const h = createHash('sha256').update(await page.screenshot({ scale: 'css' })).digest('hex').slice(0, 8);
    ((seen[t.toFixed(2)] ??= {})[h] ??= []).push(round);
  }
  console.log(css ?? 'as is', Object.entries(seen).map(([t, h]) => `${t}s: ${Object.keys(h).length === 1 ? 'same' : JSON.stringify(h)}`).join(' | '));
} finally { await close(); }
