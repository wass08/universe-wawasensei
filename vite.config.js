import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { defineConfig } from 'vite';

const root = new URL('.', import.meta.url).pathname;
const list = dir => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => `${f.parentPath ?? f.path}/${f.name}`);

// The build ships every .bin gzipped as well (.binz): static hosts don't compress them, and it saves about 14 MB per visit.
// src/files.js gets the real download sizes, for the loading bar.
function heavyFiles() {
  const zipped = new Map();
  return {
    name: 'heavy-files',
    config(_, { command }) {
      const sizes = {};
      for (const f of list(`${root}public`)) {
        const path = f.slice(`${root}public`.length);
        if (command === 'build' && f.endsWith('.bin')) zipped.set(`${path}z`, gzipSync(readFileSync(f), { level: 9 }));
        sizes[path] = zipped.get(`${path}z`)?.length ?? statSync(f).size;
      }
      return { define: { __SIZES__: JSON.stringify(sizes) } };
    },
    writeBundle({ dir }) { for (const [path, data] of zipped) writeFileSync(dir + path, data); },
  };
}

export default defineConfig({
  plugins: [heavyFiles()],
  build: { target: 'esnext', chunkSizeWarningLimit: 2000 },
  server: { hmr: false },
  // Lets a Tailscale proxy serve the preview.
  preview: { allowedHosts: ['.ts.net'] },
});
