// Headless Chrome with the real GPU: no window, no sound.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));

export async function open({ width, height, search = '?capture', url, context = {} }) {
  const server = url ? null : await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server?.listen();
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--mute-audio', '--disable-gpu-rasterization'] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, ...context });
  const errors = [];
  page.on('pageerror', e => errors.push(e.stack));
  page.on('console', m => { if (m.type() === 'error' || /GPUValidation|WGSL|THREE/.test(m.text())) errors.push(m.text()); });
  await page.goto((url ?? server.resolvedUrls.local[0]) + search);
  return { page, errors, browser, close: async () => { await browser.close(); await server?.close(); } };
}
