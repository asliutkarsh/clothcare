import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

/** Bundles the MCP server into the one file the Edge Function runs. */
export default defineConfig({
  define: { __VERSION__: JSON.stringify(version) },
  publicDir: false,
  ssr: { noExternal: true, target: 'webworker' },
  build: { ssr: 'supabase/functions/mcp/index.ts', outDir: 'dist-mcp', target: 'es2022', minify: false, rollupOptions: { output: { entryFileNames: 'index.js' } } },
});
