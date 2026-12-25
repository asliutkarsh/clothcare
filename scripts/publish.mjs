// Puts a version that is out on GitHub live: node scripts/publish.mjs <version>, or with --dry to only look at what it would do.
// First the database, then the MCP server, then the website, and the Android app last, because phones offer it as an update straight away.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { need, supabase } from './api.mjs';

const [version] = process.argv.slice(2), dry = process.argv.includes('--dry'), repo = 'asliutkarsh/clothcare';
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' }), git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const stop = (why) => { throw new Error(why); };
need('CLOUDFLARE_ACCOUNT_ID'); need('CLOUDFLARE_DOWNLOADS');

// Only what is on main and released, so the website, the app and the code are always the same version.
if (JSON.parse(readFileSync('package.json', 'utf8')).version !== version) stop(`package.json isn't at ${version}.`);
if (git('status', '--porcelain')) stop('There are changes that aren’t committed.');
git('fetch', '-q', 'origin', 'main');
const commit = git('rev-parse', 'HEAD');
if (commit !== git('rev-parse', 'origin/main')) stop('This isn’t the latest main.');
const get = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(120_000) }); return r.ok ? r : stop(`${url}: ${r.status}`); };
const release = await (await get(`https://api.github.com/repos/${repo}/releases/tags/v${version}`)).json();
const asset = release.assets.find((a) => a.name.endsWith('.apk')) ?? stop(`Release ${version} has no app yet.`), apk = Buffer.from(await (await get(asset.browser_download_url)).arrayBuffer());
const sum = createHash('sha256').update(apk).digest('hex');
if (asset.digest !== `sha256:${sum}`) stop('The app isn’t the file GitHub has.');
mkdirSync('.site', { recursive: true });
writeFileSync('.site/ClothCare.apk', apk);

// Files added since the version that's live. The database's own list has the ones an attempt that stopped halfway got to, but not every older one.
const live = (await (await get('https://clothcare.pages.dev/app.json')).json()).version;
git('fetch', '-q', 'origin', 'tag', `v${live}`);
const applied = new Set((await supabase('/database/migrations')).map((m) => m.name));
const fresh = git('diff', '--diff-filter=A', '--name-only', `v${live}`, 'HEAD', '--', 'supabase/migrations').split('\n').filter(Boolean).sort().map((f) => ({ f, name: basename(f).replace(/^\d+_|\.sql$/g, '') })).filter((m) => !applied.has(m.name));
console.log(`ClothCare ${live} → ${version}, ${commit.slice(0, 7)}, app ${sum.slice(0, 12)}. New for the database: ${fresh.map((m) => m.f).join(', ') || 'nothing'}.`);
if (dry) process.exit();

run('npm', 'run', '-s', 'build:mcp');
run('npm', 'run', '-s', 'build');
for (const { f, name } of fresh) {
  await supabase('/database/migrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, query: readFileSync(f, 'utf8') }) });
  console.log(`The database has ${f}.`);
}
run('node', 'scripts/publish-mcp.mjs');
run('node', 'scripts/publish-site.mjs', commit);
run('node', 'scripts/publish-apk.mjs', '.site/ClothCare.apk', version);
console.log(`${version} is live everywhere. Phones can take five minutes to see it.`);
