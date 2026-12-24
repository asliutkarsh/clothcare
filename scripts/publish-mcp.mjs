// Publishes the MCP server to Supabase. Run `npm run build:mcp` first.
import { readFileSync } from 'node:fs';
import { supabase } from './api.mjs';

const form = new FormData();
form.set('metadata', JSON.stringify({ name: 'mcp', entrypoint_path: 'index.js', verify_jwt: false }));
form.set('file', new File([readFileSync('dist-mcp/index.js')], 'index.js', { type: 'application/javascript' }));
const f = await supabase('/functions/deploy?slug=mcp', { method: 'POST', body: form });
console.log(`The MCP server is ${f.status?.toLowerCase()}, version ${f.version}.`);
