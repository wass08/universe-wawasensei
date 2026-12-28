// Opens the built page the ways visitors will. npm run smoke [-- <url>] ; without a URL it serves dist/. Screenshots: review/tmp/smoke.
import { mkdirSync } from 'node:fs';
import { chromium, devices } from 'playwright';
import { preview } from 'vite';

const out = 'review/tmp/smoke', SITE = 'https://universe.wawasensei.dev';
mkdirSync(out, { recursive: true });
const server = process.argv[2] ? null : await preview({ preview: { host: '127.0.0.1', port: 4179, strictPort: true } });
const url = process.argv[2] ?? 'http://127.0.0.1:4179/';
const phone = { ...devices['iPhone 15'], defaultBrowserType: undefined }, desktop = { viewport: { width: 1512, height: 860 } };
const GPU = ['--enable-unsafe-webgpu', '--mute-audio'];
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); };

async function visit(name, { context, args = GPU, before, search = '' }, look) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args });
  try {
    const page = await browser.newPage(context), errors = [], http = [], hosts = new Set();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    page.on('response', r => { if (r.status() >= 400) http.push(`${r.status()} ${r.url()}`); if (/^http/.test(r.url())) hosts.add(new URL(r.url()).host); });
    const cdp = await page.context().newCDPSession(page);
    let received = 0;
    await cdp.send('Network.enable');
    cdp.on('Network.loadingFinished', e => { received += e.encodedDataLength; });
    if (before) await before(page);
    console.log(name);
    await page.goto(url + search);
    await look(page, { errors, http, hosts, size: () => received });
    await page.screenshot({ path: `${out}/${name.replace(/\W+/g, '-')}.png`, scale: 'css' });
  } finally { await browser.close(); }
}
const ready = page => page.waitForSelector('#app[data-ready="true"]', { timeout: 60000 });
const data = page => page.evaluate(() => ({ ...document.querySelector('#app').dataset }));
const plays = async (page, backend, quality, log) => {
  const t = Date.now();
  await page.waitForFunction(() => /\d+%/.test(document.querySelector('#status').textContent));
  await page.screenshot({ path: `${out}/loading-${backend}-${quality}.png`, scale: 'css' });
  await ready(page);
  const loaded = Date.now() - t;
  await page.waitForTimeout(3000);
  const a = await data(page);
  check(a.backend === backend && a.quality === quality, `runs on ${a.backend}, ${a.quality} quality, ready after ${loaded} ms`);
  check(Number(a.time) > 0.5, `playing (t = ${a.time})`);
  check(!await page.isVisible('#loading'), 'loading screen gone');
  check(!log.errors.length && !log.http.length, `no console errors, no failed requests ${log.errors} ${log.http}`);
  check(log.hosts.size === 1, `one host only: ${[...log.hosts]}`);
  console.log(`  size ${(log.size() / 1e6).toFixed(1)} MB downloaded`);
};

await visit('desktop', { context: desktop }, async (page, log) => {
  await plays(page, 'webgpu', 'high', log);
  check(!await page.isVisible('#note'), 'no WebGL note');
  const meta = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('meta[name],meta[property]')].map(m => [m.getAttribute('name') ?? m.getAttribute('property'), m.content])));
  check(meta['og:image'] === `${SITE}/og-1200x630.jpg` && meta['twitter:image'] === meta['og:image'] && meta['twitter:card'] === 'summary_large_image' && !!meta.description, 'share tags');
  const start = Number((await data(page)).time);
  await page.click('#credits summary'); await page.keyboard.press('Space'); await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  check(await page.isVisible('#credits p') && Number((await data(page)).time) > start, 'credits open without restarting the film');
  for (const [f, status] of [['og-1200x630.jpg', 200], ['credits.txt', 200], ['fonts/OFL-Inter.txt', 200], ['fonts/OFL-JetBrainsMono.txt', 200]]) check((await page.request.get(url + f)).status() === status, f);
  for (const f of ['loop.mp4', 'review/01-prompt.png', 'captures/loop/loop-1920x1080-60.mp4', 'README.md']) check(!/video|png|markdown/.test((await page.request.get(url + f)).headers()['content-type'] ?? ''), `${f} is not published`);
});
await visit('phone', { context: phone }, async (page, log) => {
  await plays(page, 'webgpu', 'low', log);
  await page.tap('#credits summary');
  const box = await page.locator('#credits p').boundingBox();
  check(box.x >= 0 && box.x + box.width <= page.viewportSize().width, 'credits fit the screen');
});
const NO_WEBGPU = ['--disable-features=WebGPU,WebGPUService', '--disable-blink-features=WebGPU', '--mute-audio'], hide = page => page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }));
for (const [name, context, quality] of [['phone without WebGPU', phone, 'low'], ['desktop without WebGPU', desktop, 'high']]) await visit(name, { context, args: NO_WEBGPU, before: hide }, async (page, log) => {
  await plays(page, 'webgl2', quality, log);
  check(await page.isVisible('#note'), 'says it is the WebGL version');
});
const failure = async (page, text) => {
  await page.waitForSelector('#loading.failed', { timeout: 30000 });
  check((await page.textContent('#status')).includes(text) && await page.isVisible('.retry'), `message: ${await page.textContent('#status')}`);
};
await visit('no GPU support', { context: phone, before: async page => { await hide(page); await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl|webgpu/.test(k) ? null : get.call(this, k, ...a); }; }); } }, page => failure(page, 'needs WebGPU or WebGL 2'));
await visit('broken connection', { context: desktop, before: page => page.route('**/streets.bin*', r => r.abort()) }, page => failure(page, 'did not arrive'));
await visit('one lost request', { context: phone, before: async page => { let n = 0; await page.route('**/streets.bin*', r => (n++ ? r.continue() : r.abort())); } }, async page => { await ready(page); check(true, 'recovers with a second try'); });
await visit('script missing', { context: desktop, before: page => page.route('**/assets/*.js', r => r.abort()) }, page => failure(page, 'could not start'));
await visit('capture mode', { context: { viewport: { width: 1920, height: 1080 } }, search: '?capture' }, async page => {
  await page.evaluate(async () => { await window.capture.ready; await window.capture.setup('loop'); });
  for (const s of ['#credits', '#loading', '#note']) check(!await page.isVisible(s), `${s} hidden`);
});
await server?.close();
console.log(bad ? `${bad} checks FAILED` : 'all checks passed');
process.exit(bad ? 1 : 0);
