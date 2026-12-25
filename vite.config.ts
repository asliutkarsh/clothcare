import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

/** Writes /sw.js with the list of built files, so the website opens without a connection. The front page is left out: it is for people who aren't here yet. So is Claude's SDK, which is large and only there for some. */
const offline = (): Plugin => ({
  name: 'offline',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html' && !/\.webp$|\/(Landing|sdk)-/.test(f));
    const id = createHash('sha256').update(files.join() + readFileSync('index.html') + readFileSync('src/sw.js')).digest('hex').slice(0, 10);
    // Any address without a page of its own gives the bare app. `/` is the front page, which people who use the app don't need offline.
    const list = ['/app', '/icon.svg', '/manifest.webmanifest', ...files.map((f) => `/${f}`)];
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync('src/sw.js', 'utf8').replace('__ID__', id).replace('__FILES__', JSON.stringify(list)) });
  },
});

export default defineConfig({
  plugins: [react(), offline()],
  define: { __VERSION__: JSON.stringify(version) },
  build: { target: 'es2022' },
});
