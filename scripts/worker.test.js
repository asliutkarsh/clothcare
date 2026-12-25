import { expect, test, vi } from 'vitest';
import { headlines } from './news.mjs';
import { site } from './worker.js';

const page = ['text/html; charset=utf-8', '"a"', '<p>app</p>', 0];
const get = vi.fn(async () => new Response('from mcp', { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } }));
const worker = site({ '/index.html': page, '/assets/a-1.js': ['text/javascript', '"b"', 'x', 0] }, 'https://project.test/functions/v1/mcp', get);
const ask = (path, init) => worker.fetch(new Request(`https://clothcare.pages.dev${path}`, init), {});

test('pages and files', async () => {
  expect(await (await ask('/')).text()).toBe('<p>app</p>');
  expect(await (await ask('/connect/allow?authorization_id=1')).text()).toBe('<p>app</p>');
  expect((await ask('/assets/a-1.js')).headers.get('Cache-Control')).toContain('immutable');
  expect((await ask('/assets/gone.js')).status).toBe(404);
  expect((await ask('/', { headers: { 'If-None-Match': '"a"' } })).status).toBe(304);
  expect((await ask('/', { method: 'POST' })).status).toBe(405);
});

test('assistants are handed on, with only the headers they need', async () => {
  get.mockClear();
  const res = await ask('/mcp', { method: 'POST', body: '{"a":1}', headers: { Authorization: 'Bearer t', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-11-25', Cookie: 'c=1' } });
  expect(res.status).toBe(401);
  const [to, init] = get.mock.calls[0];
  expect(to).toBe('https://project.test/functions/v1/mcp');
  expect(new TextDecoder().decode(init.body)).toBe('{"a":1}');
  expect(Object.fromEntries(init.headers)).toMatchObject({ authorization: 'Bearer t', 'mcp-protocol-version': '2025-11-25' });
  expect(init.headers.has('Cookie')).toBe(false);
});

test('the sign-in description is found, and nothing else is made up', async () => {
  for (const p of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) { get.mockClear(); await ask(p); expect(get.mock.calls[0][0]).toBe('https://project.test/functions/v1/mcp/oauth-protected-resource'); }
  expect((await ask('/.well-known/oauth-authorization-server')).status).toBe(404);
});

test('a person who opens the address gets the page about it', async () => {
  const res = await ask('/mcp', { headers: { Accept: 'text/html,*/*' } });
  expect([res.status, res.headers.get('Location')]).toEqual([302, '/connect']);
});

const O = 'https://clothcare.pages.dev', post = (path, headers = {}, body = '{"model":"m"}') => ask(path, { method: 'POST', body, headers: { Origin: O, 'Content-Type': 'application/json', 'X-Ai-Key': 'my-own-key', ...headers } });
test('a question for an AI goes to one fixed address, with the person’s own key', async () => {
  get.mockClear();
  get.mockImplementation(async () => new Response('{"ok":true}', { status: 200, headers: { 'Set-Cookie': 'a=1', 'Access-Control-Allow-Origin': '*' } }));
  const res = await post('/ai/openai', { Cookie: 'c=1', 'X-Forwarded-For': '1.2.3.4' });
  expect([res.status, await res.text(), res.headers.get('Set-Cookie'), res.headers.get('Access-Control-Allow-Origin'), res.headers.get('Cache-Control')]).toEqual([200, '{"ok":true}', null, null, 'no-store']);
  expect(get.mock.calls[0][0]).toBe('https://api.openai.com/v1/responses');
  expect(get.mock.calls[0][1]).toMatchObject({ method: 'POST', redirect: 'manual' });
  expect(get.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer my-own-key', 'User-Agent': 'ClothCare', Accept: 'application/json', 'Content-Type': 'application/json' });
  await post('/ai/opencode-go', { 'X-Ai-Talk': 'abc-123' });
  expect(get.mock.calls[1][0]).toBe('https://opencode.ai/inference/go/openai/v1/chat/completions');
  expect(get.mock.calls[1][1].headers['x-opencode-session']).toBe('abc-123');
  await post('/ai/azure', { 'X-Ai-At': 'mine.openai.azure.com' });
  expect([get.mock.calls[2][0], get.mock.calls[2][1].headers['api-key']]).toEqual(['https://mine.openai.azure.com/openai/v1/responses', 'my-own-key']);
  await post('/ai/cloudflare/models', { 'X-Ai-At': 'a'.repeat(32) });
  expect(get.mock.calls[3][0]).toContain(`/accounts/${'a'.repeat(32)}/ai/models/search`);
  expect(get.mock.calls[3][1].body).toBeUndefined();
});

test('it can’t be used for anything else, or by anyone else', async () => {
  get.mockClear();
  get.mockImplementation(async () => new Response('{}'));
  for (const [path, headers, status] of [
    ['/ai/openai', { Origin: 'https://evil.example' }, 405], ['/ai/openai', { Origin: '' }, 405], ['/ai/other', {}, 404], ['/ai/', {}, 404], ['/ai/constructor', {}, 404], ['/ai/openai/files', {}, 404], ['/ai/openai/models/x', {}, 404], ['/ai/azure/models', { 'X-Ai-At': 'mine.openai.azure.com' }, 404],
    ['/ai/openai', { 'X-Ai-Key': '' }, 401], ['/ai/openai', { 'X-Ai-Key': 'has a space in it' }, 401], ['/ai/azure', { 'X-Ai-At': 'evil.example' }, 400], ['/ai/azure', { 'X-Ai-At': 'evil.example/a.openai.azure.com' }, 400], ['/ai/azure', { 'X-Ai-At': 'evil.example#.openai.azure.com' }, 400], ['/ai/cloudflare', { 'X-Ai-At': '../../user/tokens' }, 400],
  ]) expect([path, JSON.stringify(headers), (await post(path, headers)).status]).toEqual([path, JSON.stringify(headers), status]);
  expect((await ask('/ai/openai', { headers: { 'X-Ai-Key': 'my-own-key' } })).status).toBe(405);
  expect((await ask('/ai/openai', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } })).status).toBe(405);
  expect((await post('/ai/openai', {}, 'x'.repeat(12_000_001))).status).toBe(413);
  expect(get).not.toHaveBeenCalled();
  // A redirect could take the key somewhere else.
  get.mockImplementation(async () => new Response(null, { status: 302, headers: { Location: 'https://evil.example' } }));
  expect((await post('/ai/openai')).status).toBe(502);
  get.mockImplementation(async () => { throw new Error('down'); });
  expect((await post('/ai/openai')).status).toBe(502);
});

test('a page may only run its own scripts and talk to the places it needs', async () => {
  const w = site({ '/index.html': ['text/html; charset=utf-8', '"a"', '<script>let a=1</script><script type="module" src="/x.js"></script>', 0], '/a.js': ['text/javascript', '"b"', 'x', 0] }, 'https://project.test/functions/v1/mcp', get);
  const csp = async (p) => (await w.fetch(new Request(O + p), {})).headers.get('Content-Security-Policy');
  const policy = await csp('/wardrobe');
  expect(policy).toMatch(/script-src 'self' 'sha256-[A-Za-z0-9+/]{43}=';/);
  expect(policy).toContain('https://project.test wss://project.test');
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).not.toMatch(/script-src[^;]*unsafe/);
  expect(await csp('/a.js')).toBeNull();
});

test('public pages are written out, and someone’s own screens stay out of search engines', async () => {
  const page = (t) => ['text/html; charset=utf-8', `"${t}"`, `<h1>${t}</h1>`, 0];
  const w = site({ '/index.html': page('shell'), '/welcome.html': page('front'), '/privacy.html': page('privacy'), '/terms.html': page('terms') }, 'https://project.test/functions/v1/mcp', get);
  const at = async (p) => { const r = await w.fetch(new Request(O + p), {}); return [r.status, r.headers.get('X-Robots-Tag') ?? '', r.headers.get('Location') ?? (await r.text()).replace(/<\/?h1>/g, ''), !!r.headers.get('Content-Security-Policy')]; };
  expect(await at('/')).toEqual([200, '', 'front', true]);
  expect(await at('/welcome')).toEqual([200, '', 'front', true]);
  expect(await at('/privacy')).toEqual([200, '', 'privacy', true]);
  expect(await at('/terms')).toEqual([200, '', 'terms', true]);
  expect(await at('/wardrobe')).toEqual([200, 'noindex', 'shell', true]);
  expect((await at('/privacy.html')).slice(0, 3)).toEqual([308, '', '/privacy']);
  expect((await at('/index.html')).slice(0, 3)).toEqual([308, '', '/']);
  expect((await at('/constructor'))[2]).toBe('shell');
});

test('the app can ask what the newest version is', async () => {
  const about = { size: 4, version: '1.2.3', sha256: 'a'.repeat(64), news: ['Something'] }, cancel = vi.fn(), kv = (metadata, value = { cancel }) => ({ DOWNLOADS: { getWithMetadata: async (k) => (k === 'ClothCare.apk' ? { value, metadata } : {}) } });
  const res = await worker.fetch(new Request(`${O}/app.json`), kv(about));
  expect([res.status, res.headers.get('Content-Type'), await res.json()]).toEqual([200, 'application/json', about]);
  expect(cancel).toHaveBeenCalledTimes(1);
  // An app from before this has no checksum, and there may be none at all.
  expect((await worker.fetch(new Request(`${O}/app.json`), kv({ size: 4, version: '0.9.0' }))).status).toBe(404);
  expect((await worker.fetch(new Request(`${O}/app.json`), kv(null, null))).status).toBe(404);
});

test('the notice says what is new in that version', () => {
  const log = '# Changelog\n\n## [1.1.0] - 2026-01-01\n\n### Added\n\n- **Big thing.** It does a lot.\n  - **A detail**, left out.\n- **Another**, and more.\n\n### Fixed\n\n- A `small` thing works again. It did not before.\n\n## [1.0.0]\n\n- **Old.**\n\n[1.1.0]: https://example.com\n';
  expect(headlines(log, '1.1.0')).toEqual(['Big thing', 'Another', 'A small thing works again']);
  expect(headlines(log, '1.0.0')).toEqual(['Old']);
  expect(headlines(log, '2.0.0')).toEqual([]);
});
