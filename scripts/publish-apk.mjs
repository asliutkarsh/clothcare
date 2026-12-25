// Puts a signed Android app behind the download button, where installed apps also look for updates: node scripts/publish-apk.mjs <file> <version>
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cloudflare, need } from './api.mjs';
import { headlines } from './news.mjs';

const [file, version] = process.argv.slice(2), data = readFileSync(file), form = new FormData();
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error('Give the version, like 1.2.3.');
// Kept with the file itself, so what the app is told always matches what it gets. Cloudflare takes at most 1024 bytes here.
const about = { size: data.length, version, sha256: createHash('sha256').update(data).digest('hex'), news: headlines(readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'), version) };
while (Buffer.byteLength(JSON.stringify(about)) > 1000) about.news.pop();
form.set('metadata', JSON.stringify(about));
form.set('value', new File([data], 'ClothCare.apk', { type: 'application/octet-stream' }));
await cloudflare(`/storage/kv/namespaces/${need('CLOUDFLARE_DOWNLOADS')}/values/ClothCare.apk`, { method: 'PUT', body: form });
console.log(`ClothCare ${version} is uploaded, ${(data.length / 1048576).toFixed(1)} MB.`);
