import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ai, forgetKey, forgetKeys, providerOf, providers, savedKey, switchOff, useKey, type ProviderId } from './ai';
import { ask, AskError, choose, dig, fit, many, models, oneOf, thing, whole, words } from './ask';

const kept = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
const calls: { url: string; init: RequestInit; body: any }[] = [];
let answers: [number, unknown][] = [];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
beforeEach(() => { kept.clear(); calls.length = 0; vi.stubGlobal('fetch', vi.fn(async (url: string | URL, init: RequestInit = {}) => { calls.push({ url: String(url), init, body: init.body ? JSON.parse(String(init.body)) : undefined }); const [s, b] = answers.shift() ?? [500, {}]; return json(s, b); })); });
afterEach(() => { answers = []; });

const shape = thing({ name: words(), colour: oneOf(['Red', 'Blue']), pieces: many(whole()) });
const good = { name: 'Red tee', colour: 'Red', pieces: [1, 2] }, said = JSON.stringify(good);
const on = (id: ProviderId, model = 'some-model') => ({ provider: providerOf(id), saved: { key: 'my-secret-key', model, at: id === 'azure' ? 'mine.openai.azure.com' : id === 'cloudflare' ? '0'.repeat(32) : undefined } });
const q = { system: 'Look.', text: 'What is it?', photos: [{ type: 'image/jpeg', data: new Uint8Array([1, 2, 3]).buffer }], schema: shape };
const head = (i = 0) => new Headers(calls[i].init.headers);

test('a key is kept in one place and leaves nothing behind', () => {
  expect(ai()).toBeUndefined();
  useKey('gemini', { key: 'a-key', model: 'm' });
  useKey('openai', { key: 'b-key', model: 'n' });
  expect([...kept.keys()]).toEqual(['ai-keys']);
  expect(ai()).toMatchObject({ provider: { id: 'openai' }, saved: { key: 'b-key' } });
  expect(savedKey('gemini')?.key).toBe('a-key');
  switchOff();
  expect(ai()).toBeUndefined();
  forgetKey('gemini');
  expect(kept.get('ai-keys')).not.toContain('a-key');
  forgetKeys();
  expect(kept.size).toBe(0);
  kept.set('ai-keys', 'not json');
  expect(ai()).toBeUndefined();
});

test('Gemini gets the key in a header, never in the address', async () => {
  answers = [[200, { candidates: [{ content: { parts: [{ text: 'hm', thought: true }, { text: said }] }, finishReason: 'STOP' }] }]];
  expect(await ask(on('gemini', 'gemini-3.8-flash'), q)).toEqual(good);
  expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
  expect(head().get('x-goog-api-key')).toBe('my-secret-key');
  expect(calls[0].body).toMatchObject({ store: false, contents: [{ parts: [{ inlineData: { mimeType: 'image/jpeg', data: 'AQID' } }, { text: 'What is it?' }] }], generationConfig: { responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'LOW' }, responseJsonSchema: { required: ['name', 'colour', 'pieces'], additionalProperties: false } } });
});

test('Claude is asked through its own SDK, with a fallback for the models that have one', async () => {
  const msg = (stop_reason: string, text = said) => ({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'thinking', thinking: '', signature: '' }, { type: 'text', text }], stop_reason, usage: { input_tokens: 1, output_tokens: 1 } });
  answers = [[200, msg('end_turn')], [200, msg('end_turn')], [200, msg('refusal', '')], [200, msg('schema_enforcement_failed', '{')], [200, msg('end_turn')]];
  expect(await ask(on('claude', 'claude-opus-5-6'), q)).toEqual(good);
  expect(calls[0].url).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/);
  expect([head().get('authorization'), head().get('anthropic-dangerous-direct-browser-access'), head().get('anthropic-beta')]).toEqual(['Bearer my-secret-key', 'true', 'server-side-fallback-2026-07-01']);
  expect(calls[0].body).toMatchObject({ model: 'claude-opus-5-6', fallbacks: 'default', output_config: { effort: 'low', format: { type: 'json_schema' } } });
  await ask(on('claude', 'claude-haiku-5-5'), q);
  expect(calls[1].body.fallbacks).toBeUndefined();
  await expect(ask(on('claude', 'claude-opus-5-6'), q)).rejects.toMatchObject({ kind: 'refused' });
  expect(await ask(on('claude', 'claude-opus-5-6'), q)).toEqual(good);
  expect(calls.at(-1)!.body.output_config).toBeUndefined();
});

test('OpenAI and Azure are asked not to keep it, and go by way of the website’s own address', async () => {
  const out = { output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: said }] }] };
  answers = [[200, out], [200, out], [200, { output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] }]];
  expect(await ask(on('openai', 'gpt-6-luna'), q)).toEqual(good);
  expect([calls[0].url, head().get('x-ai-key'), head().get('authorization')]).toEqual(['/ai/openai', 'my-secret-key', null]);
  expect(calls[0].body).toMatchObject({ model: 'gpt-6-luna', store: false, reasoning: { effort: 'low' }, text: { format: { type: 'json_schema', strict: true } }, input: [{ content: [{ type: 'input_image', image_url: 'data:image/jpeg;base64,AQID' }, { type: 'input_text' }] }] });
  await ask(on('azure', 'my-own-name'), q);
  expect([calls[1].url, head(1).get('x-ai-at'), calls[1].body.reasoning]).toEqual(['/ai/azure', 'mine.openai.azure.com', undefined]);
  await expect(ask(on('openai'), q)).rejects.toMatchObject({ kind: 'refused' });
});

test('a model that doesn’t know strict answers is asked again in a simpler way', async () => {
  answers = [[400, { errors: [{ message: 'response_format is not supported' }] }], [200, { choices: [{ message: { content: `Here you go:\n\`\`\`json\n${said}\n\`\`\`` } }] }]];
  expect(await ask(on('cloudflare'), q)).toEqual(good);
  expect(calls[0].body.response_format.json_schema).toMatchObject({ name: 'answer', strict: true });
  expect(calls[0].body.max_tokens).toBe(4000);
  expect(calls[1].body.response_format).toBeUndefined();
  expect(calls[1].body.messages[0].content).toContain('JSON Schema');
});

test('OpenCode Go gets one conversation, and says who it is', async () => {
  answers = [[200, { choices: [{ message: { content: said } }] }], [200, { choices: [{ message: { content: said } }] }]];
  await ask(on('opencode-go'), q); await ask(on('opencode-go'), q);
  expect(calls[0].url).toBe('/ai/opencode-go');
  expect(head().get('x-ai-talk')).toMatch(/^[\w-]{8,64}$/);
  expect(head(1).get('x-ai-talk')).toBe(head().get('x-ai-talk'));
  expect(calls[0].body.max_tokens).toBeUndefined();
});

test('what goes wrong is said in a way that helps', async () => {
  const kind = async (id: ProviderId, status: number, body: unknown) => { answers = [[status, body], [status, body], [status, body]]; return ask(on(id), q).then(() => 'fine', (e: AskError) => `${e.kind}: ${e.message}`); };
  expect(await kind('gemini', 400, { error: { message: 'API key not valid.', details: [{ reason: 'API_KEY_INVALID' }] } })).toMatch(/^key: Gemini didn’t accept/);
  expect(await kind('claude', 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })).toMatch(/^key: Claude didn’t accept/);
  expect(await kind('claude', 400, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } })).toMatch(/^money: /);
  expect(await kind('openai', 429, { error: { message: 'You exceeded your current quota, please check your plan and billing details', code: 'insufficient_quota' } })).toMatch(/^money: /);
  expect(await kind('gemini', 429, { error: { message: 'Resource has been exhausted' } })).toMatch(/^limit: /);
  expect(await kind('azure', 404, { error: { code: 'DeploymentNotFound' } })).toMatch(/^model: Azure couldn’t find that. Check the address and the deployment name/);
  expect(await kind('cloudflare', 403, { errors: [{ code: 5035, message: 'AiError: Model x is not available on the Workers Free plan. Upgrade to access this model: https://dash.cloudflare.com/' }] })).toBe('model: This model needs a paid plan with Cloudflare. Choose another one.');
  expect(await kind('opencode', 503, {})).toMatch(/^busy: /);
  expect(await kind('opencode', 200, { choices: [{ message: { content: 'I can’t do JSON.' } }] })).toMatch(/^muddle: /);
  vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
  expect(await ask(on('gemini'), q).catch((e: AskError) => e.kind)).toBe('offline');
  // No message gives the key away.
  expect(await kind('openai', 401, { error: { message: 'Incorrect API key provided: my-secret-key' } })).not.toContain('my-secret');
});

test('answers are made to fit', () => {
  expect(fit(shape, { name: ' Tee ', colour: 'red', pieces: ['3', 4.2, 'x'], extra: 1 })).toEqual({ name: 'Tee', colour: 'Red', pieces: [3, 4, 0] });
  expect(fit(shape, { name: 'unknown', colour: 'mauve' })).toEqual({ name: '', colour: 'unknown', pieces: [] });
  expect(fit(shape, undefined)).toEqual({ name: '', colour: 'unknown', pieces: [] });
  expect([dig('x {"a":1} y'), dig('none'), dig('{oops}')]).toEqual([{ a: 1 }, undefined, undefined]);
});

test('only models that can look are offered, and a sensible one comes first', async () => {
  answers = [[200, { models: [['gemini-3.8-flash', 'generateContent'], ['gemini-3.8-flash-tts', 'generateContent'], ['gemini-embedding-2', 'embedContent'], ['gemma-4', 'generateContent']].map(([n, m]) => ({ name: `models/${n}`, displayName: n, supportedGenerationMethods: [m] })) }],
    [200, { data: [{ id: 'gpt-6-luna', type: 'chat', modalities: { input: ['text/plain', 'image/jpeg'] }, cost: { text: { input: { price: 0.1 }, output: { price: 0.5 } } } }, { id: 'hy4-flash-free', type: 'chat', modalities: { input: ['image/jpeg'] } }, { id: 'words-only', type: 'chat', modalities: { input: ['text/plain'] } }] }],
    [200, { data: ['gpt-6.2-sol', 'gpt-6-luna', 'gpt-6-luna-2026-09-22', 'gpt-realtime-3', 'whisper-2', 'dall-e-4'].map((id) => ({ id })) }]];
  expect((await models('gemini', { key: 'k' })).map((m) => m.id)).toEqual(['gemini-3.8-flash']);
  const open = await models('opencode', { key: 'k' });
  expect(open).toEqual([{ id: 'gpt-6-luna', label: 'gpt-6-luna ($0.10 in, $0.50 out)' }]);
  expect(head(1).get('authorization')).toBeNull();
  const all = await models('openai', { key: 'k' });
  expect(all.map((m) => m.id)).toEqual(['gpt-6-luna', 'gpt-6.2-sol']);
  expect([choose('openai', all), choose('openai', all, 'gpt-6.2-sol'), choose('openai', all, 'gone'), choose('openai', [])]).toEqual(['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6-luna', undefined]);
});

test('addresses for Azure and Cloudflare are checked', () => {
  const azure = providerOf('azure').at!.read, cf = providerOf('cloudflare').at!.read;
  expect(azure('https://My-Thing.openai.azure.com/openai/v1/')).toBe('my-thing.openai.azure.com');
  expect(azure('my-thing.services.ai.azure.com')).toBe('my-thing.services.ai.azure.com');
  for (const bad of ['https://evil.com', 'openai.azure.com', 'https://a.openai.azure.com.evil.com', 'https://evil.com/a.openai.azure.com', '']) expect(azure(bad)).toBeUndefined();
  expect(cf(` ${'AB'.repeat(16)} `)).toBe('ab'.repeat(16));
  expect(cf('short')).toBeUndefined();
  expect(providers.map((p) => p.id)).toHaveLength(7);
});
