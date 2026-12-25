import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { exportJWK, createLocalJWKSet, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { addDays, today } from '../../../src/data/days';
import { defaults, newPiece } from '../../../src/data/rules';
import type { Piece, Settings } from '../../../src/data/types';
import { mcp } from './server';

const url = 'https://project.test', resource = 'https://clothcare.pages.dev/mcp', me = '11111111-1111-4111-8111-111111111111';
type Row = { kind: string; id: string; body: Record<string, unknown> | null; edited: number; seq: number };
let sign: (claims: object) => Promise<string>, keys: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('ES256');
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), alg: 'ES256', kid: 'k' }] });
  sign = (claims) => new SignJWT({ sub: me, client_id: 'claude', session_id: 's', ...claims }).setProtectedHeader({ alg: 'ES256', kid: 'k' }).setIssuer(`${url}/auth/v1`).setAudience('authenticated').setIssuedAt().setExpirationTime('1h').sign(privateKey);
});

/** An account that follows the same rules as the push function in supabase/migrations. */
function account() {
  const rows = new Map<string, Row>();
  const state = { seq: 0, connected: true, down: false, meddle: undefined as (() => void) | undefined };
  const put = (kind: string, id: string, body: object | null, edited = Date.now()) => rows.set(`${kind}:${id}`, { kind, id, body: body as Row['body'], edited, seq: ++state.seq });
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const get = vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const u = new URL(String(input));
    if (state.down) return reply({}, 503);
    if (u.host === 'api.open-meteo.com') return reply({}, 500);
    if (u.pathname === '/rest/v1/rpc/connected') return reply(state.connected);
    if (u.pathname === '/rest/v1/records') {
      const after = Number(u.searchParams.get('seq')!.slice(3));
      return reply([...rows.values()].filter((r) => r.body && r.seq > after).sort((a, b) => a.seq - b.seq).slice(0, Number(u.searchParams.get('limit'))));
    }
    if (u.pathname === '/rest/v1/rpc/push') {
      state.meddle?.(); state.meddle = undefined;
      const refused = [];
      for (const c of JSON.parse(String(init!.body)).changes) {
        const now = rows.get(`${c.kind}:${c.id}`);
        if (now && now.edited !== c.base) { refused.push({ kind: c.kind, id: c.id, body: now.body, edited: now.edited }); continue; }
        if (c.kind === 'settings' || (c.body === null && c.kind !== 'entries')) return reply({ code: '42501' }, 403);
        if (c.kind === 'pieces') c.body.photoIds = now?.body?.photoIds ?? [];
        if (c.kind === 'entries' && now?.body?.photo && !c.body) return reply({ code: '42501' }, 403);
        if (c.kind === 'entries' && c.body) c.body.photo = now?.body?.photo;
        put(c.kind, c.id, c.body, c.edited);
      }
      return reply({ refused, seq: state.seq });
    }
    if (u.pathname.startsWith(`/storage/v1/object/authenticated/photos/${me}/`)) return new Response(new Uint8Array([255, 216, 255]), { headers: { 'Content-Type': 'image/jpeg' } });
    return reply({}, 404);
  });
  return { rows, state, put, get, of: <T>(kind: string) => [...rows.values()].filter((r) => r.kind === kind && r.body).map((r) => r.body as T) };
}

let a: ReturnType<typeof account>, serve: ReturnType<typeof mcp>, client: Client;
const piece = (name: string, category: string, more: Partial<Piece> = {}) => { const p = { ...newPiece({ name, category }), ...more }; a.put('pieces', p.id, p); return p; };
const settings = (s: Partial<Settings>) => a.put('settings', 'settings', { ...defaults, ...s });
async function connect(claims = {}) {
  const c = new Client({ name: 'test', version: '1' });
  const token = await sign(claims);
  await c.connect(new StreamableHTTPClientTransport(new URL(resource), { fetch: (u, i) => serve(new Request(u, i)), requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return c;
}
async function call(name: string, args: object = {}) {
  const r = await client.callTool({ name, arguments: args as Record<string, unknown> });
  const text = (r.content as { type: string; text: string }[])[0].text;
  if (r.isError) throw new Error(text);
  return JSON.parse(text);
}
beforeEach(async () => {
  a = account();
  serve = mcp({ url, apikey: 'pk', resource, version: '9.9.9', keys, fetch: a.get as typeof fetch });
  settings({ name: 'Mira', autoCare: true, zone: 'UTC' });
  client = await connect();
});

test('strangers are told where to sign in', async () => {
  const ask = (headers = {}) => serve(new Request(resource, { method: 'POST', headers, body: '{}' }));
  const res = await ask();
  expect(res.status).toBe(401);
  expect(res.headers.get('WWW-Authenticate')).toBe('Bearer resource_metadata="https://clothcare.pages.dev/.well-known/oauth-protected-resource/mcp"');
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  const about = await (await serve(new Request(`${url}/functions/v1/mcp/oauth-protected-resource`))).json();
  expect(about).toMatchObject({ resource, authorization_servers: [`${url}/auth/v1`] });
  expect((await serve(new Request(resource, { method: 'OPTIONS' }))).status).toBe(204);
});

test('only a token made for a connected app is let in', async () => {
  const status = async (token: string) => (await serve(new Request(resource, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{}' }))).status;
  expect(await status(await sign({ client_id: undefined }))).toBe(401);
  expect(await status('not.a.token')).toBe(401);
  const other = await generateKeyPair('ES256');
  expect(await status(await new SignJWT({ sub: me, client_id: 'x' }).setProtectedHeader({ alg: 'ES256', kid: 'k' }).setIssuer(`${url}/auth/v1`).setAudience('authenticated').setExpirationTime('1h').sign(other.privateKey))).toBe(401);
  a.state.connected = false;
  expect(await status(await sign({}))).toBe(401);
  a.state.connected = true; a.state.down = true;
  expect(await status(await sign({}))).toBe(503);
});

test('every tool says what it does and whether it changes anything', async () => {
  const { tools } = await client.listTools();
  expect(tools.length).toBe(19);
  for (const t of tools) { expect(t.title).toBeTruthy(); expect(t.description!.length).toBeGreaterThan(30); expect(typeof t.annotations?.readOnlyHint).toBe('boolean'); }
  expect(tools.filter((t) => t.annotations!.destructiveHint).map((t) => t.name)).toEqual(['cancel_plan']);
  expect(client.getServerVersion()).toMatchObject({ name: 'clothcare', version: '9.9.9' });
  expect(client.getInstructions()).toContain('get_overview');
});

test('the overview reads the whole wardrobe, however many pages it takes', async () => {
  for (let i = 0; i < 1203; i++) piece(`Tee ${i}`, 'Tops', i < 2 ? { status: 'dirty' } : {});
  const o = await call('get_overview');
  expect(o).toMatchObject({ today: today(), name: 'Mira', pieces: { owned: 1203, to_wash: ['Tee 0', 'Tee 1'] } });
  expect((await call('search_wardrobe', { text: 'tee 120', limit: 2 }))).toMatchObject({ found: 5, more: true });
});

test('the wash comes sorted into loads, by what the labels say', async () => {
  piece('White Shirt', 'Tops', { status: 'dirty', colour: 'White', careNotes: '40°, iron damp' }); piece('Black Jeans', 'Bottoms', { status: 'dirty', colour: 'Black' });
  expect((await call('update_piece', { piece: 'Black Jeans', care_label: { how: 'machine', max_temperature: 30, gentle: true } })).changed).toMatchObject({ care_label: '30°, gentle' });
  expect((await call('get_overview')).wash_loads).toEqual([{ load: 'Lights', degrees: 40, pieces: ['White Shirt'] }, { load: 'Gentle darks', degrees: 30, pieces: ['Black Jeans'] }]);
  expect((await call('update_piece', { piece: 'Black Jeans', care_label: { how: 'dry_clean', max_temperature: 30 } })).changed).toMatchObject({ care_label: 'Dry clean' });
  expect(a.of<Piece>('pieces').find((p) => p.name === 'Black Jeans')!.label).toEqual({ how: 'dry' });
});

test('the overview knows the challenge they are doing', async () => {
  const ten = Array.from({ length: 10 }, (_, i) => piece(`Piece ${i}`, i < 5 ? 'Tops' : 'Bottoms'));
  settings({ challenge: { kind: 'ten', start: addDays(today(), -1), pieceIds: ten.map((p) => p.id) } });
  await call('log_wear', { pieces: ['Piece 0', 'Piece 5'], day: addDays(today(), -1) });
  expect((await call('get_overview')).challenge).toMatchObject({ done: 1, of: 10, ends: addDays(today(), 12), pieces: ten.map((p) => p.name) });
});

test('dates go by the clock where they live', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-24T23:30:00Z'), toFake: ['Date'] });
  try {
    settings({ zone: 'Asia/Kolkata' });
    expect((await call('get_overview')).today).toBe('2026-12-25');
    settings({ zone: 'America/New_York' });
    expect((await call('get_overview')).today).toBe('2026-12-24');
  } finally { vi.useRealTimers(); }
});

test('logging a wear counts once, and puts what needs it on the wash pile', async () => {
  const tee = piece('White Tee', 'Tops'), coat = piece('Camel Coat', 'Outerwear');
  const r = await call('log_wear', { pieces: ['white tee', coat.id] });
  expect(r.to_wash).toEqual(['White Tee']);
  expect(a.of<Piece>('pieces').find((p) => p.id === tee.id)!.status).toBe('dirty');
  expect(a.of<Piece>('pieces').find((p) => p.id === coat.id)!.status).toBe('clean');
  expect(await call('log_wear', { pieces: ['White Tee', 'Camel Coat'] })).toHaveProperty('already_logged');
  expect(a.of('entries')).toHaveLength(1);
  await expect(call('log_wear', { pieces: ['White Tee'], day: addDays(today(), 2) })).rejects.toThrow('plan_look');
  expect(await call('finish_wash')).toMatchObject({ washed: ['White Tee'] });
  await expect(call('finish_wash')).rejects.toThrow('Nothing is waiting');
});

test('a piece goes on the wash pile after its own number of wears', async () => {
  settings({ washAfter: { Tops: 2 } });
  const jeans = piece('Blue Jeans', 'Bottoms'); piece('White Tee', 'Tops');
  expect((await call('update_piece', { piece: 'Blue Jeans', wash_after_wears: 3 })).changed).toMatchObject({ washed_after_wears: 3 });
  const wear = (n: number, pieces: string[]) => call('log_wear', { pieces, day: addDays(today(), n) });
  expect((await wear(-3, ['Blue Jeans', 'White Tee'])).to_wash).toEqual([]);
  expect((await wear(-2, ['Blue Jeans', 'White Tee'])).to_wash).toEqual(['White Tee']);
  expect((await call('get_piece', { piece: 'Blue Jeans', photo: false }))).toMatchObject({ worn_since_wash: 2, status: 'clean' });
  expect((await wear(-1, ['Blue Jeans'])).to_wash).toEqual(['Blue Jeans']);
  expect((await call('finish_wash')).washed.sort()).toEqual(['Blue Jeans', 'White Tee']);
  expect(a.of<Piece>('pieces').find((p) => p.id === jeans.id)).toMatchObject({ status: 'clean', washEvery: 3, washedAt: expect.any(Number) });
  expect((await wear(0, ['Blue Jeans'])).to_wash).toEqual([]);
  // Saying it's clean counts as washed, and changing something else doesn't.
  await call('update_piece', { piece: 'Blue Jeans', status: 'dirty' }); await call('update_piece', { piece: 'Blue Jeans', status: 'clean' });
  expect((await call('get_piece', { piece: 'Blue Jeans', photo: false })).worn_since_wash).toBeUndefined();
});

test('a plan can be made, worn or cancelled', async () => {
  piece('Navy Blazer', 'Outerwear', { status: 'press' }); piece('Oxford Shirt', 'Tops');
  const day = addDays(today(), 1);
  const saved = await call('save_look', { name: 'Clean Desk', pieces: ['Navy Blazer', 'Oxford Shirt'] });
  expect(await call('save_look', { name: 'Again', pieces: ['Oxford Shirt', 'Navy Blazer'] })).toEqual({ already_saved: { id: saved.saved.id, name: 'Clean Desk' } });
  const p = await call('plan_look', { day, look: 'clean desk' });
  expect(p).toMatchObject({ planned: { day, look: 'Clean Desk' }, to_sort_out: ['Navy Blazer needs pressing'] });
  expect(await call('plan_look', { day, look: 'Clean Desk' })).toHaveProperty('already_there');
  expect((await call('get_calendar', { from: day, to: day })).entries).toHaveLength(1);
  await call('cancel_plan', { entry_id: p.planned.entry_id });
  expect(a.of('entries')).toHaveLength(0);
  await expect(call('plan_look', { day: addDays(today(), -1), look: 'Clean Desk' })).rejects.toThrow('passed');
  const w = await call('log_wear', { look: 'Clean Desk' });
  await expect(call('cancel_plan', { entry_id: w.logged.entry_id })).rejects.toThrow('already worn');
});

test('a change made on a phone at the same moment is kept', async () => {
  const coat = piece('Camel Coat', 'Outerwear', { photoIds: ['ph1'] });
  a.state.meddle = () => a.put('pieces', coat.id, { ...coat, price: 290, updatedAt: Date.now() + 5 }, Date.now() + 5);
  await call('update_piece', { piece: 'Camel Coat', fabric: 'Wool', tags: ['#Winter Warm'] });
  expect(a.of<Piece>('pieces')[0]).toMatchObject({ price: 290, fabric: 'Wool', tags: ['winter-warm'], photoIds: ['ph1'] });
});

test('names have to point at one piece', async () => {
  piece('Black Boots', 'Shoes'); piece('Brown Boots', 'Shoes');
  await expect(call('get_piece', { piece: 'boots' })).rejects.toThrow('More than one');
  await expect(call('get_piece', { piece: 'sandals' })).rejects.toThrow('There is no piece');
  expect((await call('get_piece', { piece: 'black boots' })).name).toBe('Black Boots');
  await expect(call('add_pieces', { pieces: [{ name: 'Hat', category: 'Headgear' }] })).rejects.toThrow('Theirs are');
});

test('a photo comes with its piece', async () => {
  piece('Camel Coat', 'Outerwear', { photoIds: ['ph1'] });
  const r = await client.callTool({ name: 'get_piece', arguments: { piece: 'Camel Coat' } });
  expect((r.content as { type: string }[])[1]).toEqual({ type: 'image', data: '/9j/', mimeType: 'image/jpeg' });
});

test('looks are put together from what is clean and at home', async () => {
  piece('White Tee', 'Tops'); piece('Grey Tee', 'Tops', { status: 'dirty' }); piece('Blue Jeans', 'Bottoms'); piece('Black Boots', 'Shoes', { away: { how: 'lent', since: today(), where: 'Sam' } });
  const { looks } = await call('suggest_looks', { temperature: 18, rain: false, count: 1 });
  const names = looks[0].pieces.map((p: { name: string }) => p.name);
  expect(names).toEqual(expect.arrayContaining(['White Tee', 'Blue Jeans']));
  expect(names).not.toContain('Grey Tee'); expect(names).not.toContain('Black Boots');
});

test('something new is weighed against what is owned', async () => {
  settings({ name: 'Mira', budget: 200, zone: 'UTC' });
  piece('Camel Wool Coat', 'Outerwear', { colour: 'Sand' }); piece('Blue Jeans', 'Bottoms', { colour: 'Blue', price: 80, boughtOn: today() });
  const v = await call('check_before_buying', { name: 'Camel Coat', category: 'Outerwear', colour: 'Sand', price: 290 });
  expect(v.same_thing_and_colour).toHaveLength(1);
  expect(v.budget).toEqual({ monthly: 200, spent_this_month: 80, left_after_buying: -170 });
  await call('add_to_wishlist', { name: 'Camel Coat', category: 'outerwear', price: 290, link: 'shop.example/coat' });
  expect((await call('search_wardrobe', { where: 'wishlist' })).found).toBe(1);
  expect((await call('get_overview')).pieces.owned).toBe(2);
});

test('trips keep their packing list as things are added', async () => {
  piece('Trench Coat', 'Outerwear');
  const start = addDays(today(), 10), end = addDays(today(), 13);
  const t = await call('save_trip', { city: 'Lisbon', start, end, pack: ['Trench Coat'], also_pack: ['Charger'] });
  const again = await call('save_trip', { trip: 'Lisbon', name: 'Long weekend', pack: ['Trench Coat'], also_pack: ['charger', 'Book'] });
  expect(again.saved).toMatchObject({ id: t.saved.id, name: 'Long weekend', packing: ['Trench Coat', 'Charger', 'Book'] });
  await expect(call('save_trip', { city: 'Rome', start: end, end: start })).rejects.toThrow('ends before');
  expect((await call('list_trips')).trips[0].packing).toHaveLength(3);
});

test('a wrong date is refused before anything is read', async () => {
  const before = a.get.mock.calls.length;
  await expect(call('plan_look', { day: '2026-02-30', pieces: ['x'] })).rejects.toThrow('no such day');
  expect(a.get.mock.calls.slice(before).every(([u]) => String(u).endsWith('/connected'))).toBe(true);
});

test('where something is, and that it came back', async () => {
  piece('Navy Blazer', 'Outerwear');
  expect((await call('set_whereabouts', { piece: 'Navy Blazer', now: 'lent', who_or_where: 'Sam', back_on: addDays(today(), 3) })).changed.away).toContain('Sam');
  expect((await call('get_overview')).away).toHaveLength(1);
  await call('set_whereabouts', { piece: 'Navy Blazer', now: 'home' });
  expect((await call('search_wardrobe', { where: 'away' })).found).toBe(0);
  expect((await call('get_insights')).of).toBe(1);
});

test('it knows what needs mending and how a look felt', async () => {
  const tee = piece('White Tee', 'Tops'); piece('Striped Shirt', 'Tops', { mend: { what: 'Loose button', on: today() } }); const jeans = piece('Blue Jeans', 'Bottoms');
  a.put('entries', 'e1', { id: 'e1', createdAt: 1, updatedAt: 1, day: addDays(today(), -1), kind: 'worn', pieceIds: [tee.id, jeans.id], feel: { warmth: 'cold', love: 'yes', temp: 12 } });
  expect((await call('get_piece', { piece: 'Striped Shirt' })).to_mend).toBe('Loose button');
  expect((await call('get_calendar', { from: addDays(today(), -2), to: today() })).entries[0].felt).toBe('Too cold, loved it');
  const { looks } = await call('suggest_looks', { temperature: 18, rain: false, count: 3 });
  expect(JSON.stringify(looks)).not.toContain('Striped Shirt');
});
