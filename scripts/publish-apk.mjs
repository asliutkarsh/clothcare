// Puts a signed Android app behind the download button: node scripts/publish-apk.mjs <file> <version>
import { readFileSync } from 'node:fs';
import { cloudflare, need } from './api.mjs';

const [file, version] = process.argv.slice(2), data = readFileSync(file), form = new FormData();
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error('Give the version, like 1.2.3.');
form.set('metadata', JSON.stringify({ size: data.length, version }));
form.set('value', new File([data], 'ClothCare.apk', { type: 'application/octet-stream' }));
await cloudflare(`/storage/kv/namespaces/${need('CLOUDFLARE_DOWNLOADS')}/values/ClothCare.apk`, { method: 'PUT', body: form });
console.log(`ClothCare ${version} is uploaded, ${(data.length / 1048576).toFixed(1)} MB.`);
