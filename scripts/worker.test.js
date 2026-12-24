import { expect, test, vi } from 'vitest';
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
