// Opens the served page as a desktop and as a phone. node scripts/check-served.mjs <url>
import { open } from './browser.mjs';

const url = process.argv[2];
const phone = { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
for (const [name, context, search] of [['desktop', {}, ''], ['phone', phone, ''], ['phone, no WebGPU', phone, '?webgl'], ['held frame', {}, '?t=7']]) {
  const { page, errors, close } = await open({ width: 1512, height: 860, url, search, context });
  try {
    await page.waitForSelector('#app[data-ready="true"]', { timeout: 30000 });
    await page.waitForTimeout(3500);
    const state = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      return { ...document.querySelector('#app').dataset, secure: isSecureContext, canvas: `${c.width}x${c.height}`, font: document.fonts.check("500 40px 'JetBrains Mono'") };
    });
    await page.screenshot({ path: `review/tmp/served-${name.replace(/\W+/g, '-')}.png`, scale: 'css' });
    console.log(name, JSON.stringify(state), errors);
  } finally { await close(); }
}
