// Publishes dist/ to Cloudflare Pages as one worker. Run `npm run build` first.
// It goes out in two steps, so nobody lands between versions: first the new files behind the old pages, then the new pages.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';
import { cloudflare } from './api.mjs';

const site = 'https://clothcare.pages.dev', mcp = `https://${process.env.SUPABASE_PROJECT ?? 'bkzjiymddvflrmpjneox'}.supabase.co/functions/v1/mcp`;
const [commit = ''] = process.argv.slice(2), live = '.site/files.json', { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' };

const files = {};
for (const e of readdirSync('dist', { recursive: true, withFileTypes: true })) {
  // Files like _headers are notes for Cloudflare, not part of the site.
  if (!e.isFile() || e.name.startsWith('_')) continue;
  const full = `${e.parentPath}/${e.name}`, path = full.slice('dist'.length), type = types[extname(e.name)];
  if (!type) throw new Error(`No type for ${path}`);
  const data = readFileSync(full), binary = /image\/(png|webp|jpeg)|woff2/.test(type);
  files[path] = [type, `"${createHash('sha256').update(data).digest('hex').slice(0, 20)}"`, data.toString(binary ? 'base64' : 'utf8'), binary ? 1 : 0];
}
const assets = (from) => Object.fromEntries(Object.entries(from).filter(([k]) => k.startsWith('/assets/')));

async function publish(set) {
  const code = `const files = ${JSON.stringify(set)};\n${readFileSync('scripts/worker.js', 'utf8').replace('export const site', 'const site')}\nexport default site(files, ${JSON.stringify(mcp)});\n`;
  const bundle = new FormData(), form = new FormData();
  bundle.set('metadata', JSON.stringify({ main_module: '_worker.js' }));
  bundle.set('_worker.js', new File([code], '_worker.js', { type: 'application/javascript+module' }));
  for (const [k, v] of Object.entries({ manifest: '{}', branch: 'main', commit_hash: commit, commit_message: `ClothCare ${version}`, commit_dirty: 'true' })) form.set(k, v);
  form.set('_worker.bundle', new File([await new Response(bundle).arrayBuffer()], '_worker.bundle'));
  const { result } = await cloudflare('/pages/projects/clothcare/deployments', { method: 'POST', body: form });
  for (let i = 0; i < 30; i++) {
    const { latest_stage: s } = (await cloudflare(`/pages/projects/clothcare/deployments/${result.id}`)).result;
    if (s.status === 'failure') throw new Error(`Publishing failed at ${s.name}.`);
    if (s.name === 'deploy' && s.status === 'success') return;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error('Publishing is taking too long.');
}
const until = async (what, good) => { for (let i = 0; i < 40; i++) { if (await good().catch(() => false)) return console.log(what); await new Promise((r) => setTimeout(r, 2000)); } throw new Error(`Gave up waiting: ${what}`); };
const up = async (path) => (await fetch(site + path, { method: 'HEAD' })).status === 200;
const fresh = Object.keys(files).filter((f) => /^\/assets\/index-.*\.(js|css)$/.test(f));

const old = existsSync(live) ? JSON.parse(readFileSync(live, 'utf8')) : undefined;
if (old) {
  await publish({ ...old, ...assets(files) });
  await until('The new files are reachable.', async () => { for (let n = 0; n < 3; n++) if (!(await Promise.all(fresh.map(up))).every(Boolean)) return false; return true; });
}
// Pages that are still open may ask for a file from the version before.
await publish({ ...(old && Object.fromEntries(Object.entries(assets(old)).filter(([k]) => !k.endsWith('.woff2')))), ...files });
mkdirSync('.site', { recursive: true });
writeFileSync(live, JSON.stringify(files));
await until(`${version} is live at ${site}.`, async () => (await (await fetch(`${site}/`)).text()).includes(fresh.find((f) => f.endsWith('.js'))));
