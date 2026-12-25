import { CapacitorHttp } from '@capacitor/core';
import type { NewPhoto } from '../data/actions';
import { handedOn, providerOf, type Ai, type Provider, type ProviderId, type Saved } from './ai';
import { native } from './native';

/** The part that talks to the seven providers. Everything above it asks one question and gets one tidy answer. */

/** Every field is always filled in: words that aren't known are empty, choices are "unknown". All seven understand schemas this plain. */
export type Schema =
  | { type: 'string'; description?: string; enum?: readonly string[] }
  | { type: 'integer' | 'number' | 'boolean'; description?: string }
  | { type: 'array'; description?: string; items: Schema }
  | { type: 'object'; description?: string; properties: Record<string, Schema> };
export type Got<S> = S extends { type: 'object'; properties: infer P } ? { [K in keyof P]: Got<P[K]> } : S extends { type: 'array'; items: infer I } ? Got<I>[] : S extends { type: 'boolean' } ? boolean : S extends { type: 'integer' | 'number' } ? number : string;
export const words = (description?: string) => ({ type: 'string', description }) as const;
export const oneOf = (list: readonly string[], description?: string) => ({ type: 'string', enum: [...new Set([...list, 'unknown'])], description }) as const;
export const whole = (description?: string) => ({ type: 'integer', description }) as const;
export const amount = (description?: string) => ({ type: 'number', description }) as const;
export const yes = (description?: string) => ({ type: 'boolean', description }) as const;
export const many = <S extends Schema>(items: S, description?: string) => ({ type: 'array', items, description }) as const;
export const thing = <P extends Record<string, Schema>>(properties: P, description?: string) => ({ type: 'object', properties, description }) as const;

const strict = (s: Schema): object => s.type === 'object' ? { type: 'object', ...(s.description && { description: s.description }), properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, strict(v)])), required: Object.keys(s.properties), additionalProperties: false }
  : s.type === 'array' ? { type: 'array', ...(s.description && { description: s.description }), items: strict(s.items) } : { type: s.type, ...(s.description && { description: s.description }), ...('enum' in s && s.enum && { enum: s.enum }) };

/** Makes an answer fit, whatever came back: a model without strict answers may leave things out or make them up. */
export function fit(s: Schema, v: unknown): unknown {
  if (s.type === 'object') return Object.fromEntries(Object.entries(s.properties).map(([k, x]) => [k, fit(x, v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined)]));
  if (s.type === 'array') return Array.isArray(v) ? v.map((x) => fit(s.items, x)) : [];
  if (s.type === 'boolean') return v === true || v === 'true';
  if (s.type === 'integer' || s.type === 'number') { const n = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseFloat(v) : NaN; return Number.isFinite(n) ? (s.type === 'integer' ? Math.round(n) : n) : 0; }
  const t = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '', list = 'enum' in s ? s.enum : undefined;
  if (!list) return /^(unknown|none|n\/a|null)$/i.test(t) ? '' : t;
  return list.find((x) => x.toLowerCase() === t.toLowerCase()) ?? 'unknown';
}
/** The object in an answer that may have a code fence or a sentence round it. */
export function dig(text: string): unknown {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) return undefined;
  try { return JSON.parse(text.slice(a, b + 1)); } catch { return undefined; }
}

export type Trouble = 'key' | 'money' | 'limit' | 'model' | 'refused' | 'offline' | 'busy' | 'muddle';
export class AskError extends Error {
  constructor(readonly kind: Trouble, message: string) { super(message); }
}

export interface Question<S extends Schema> { system: string; text: string; /** JPEGs, already small. */ photos?: NewPhoto[]; schema: S }
interface Call { system: string; text: string; photos: string[]; schema: object }
interface Reply { status: number; data: any }

const base64 = (data: ArrayBuffer) => { const b = new Uint8Array(data); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const WAIT = 90_000;
/** One conversation per visit, for OpenCode Go, which asks for it. */
const talk = globalThis.crypto?.randomUUID?.() ?? 'clothcare';

async function http(url: string, headers: Record<string, string>, body?: object, plainly = false): Promise<Reply> {
  if (native && !plainly) {
    // The phone makes the call itself, so nothing has to go by way of ClothCare.
    const r = await CapacitorHttp.request({ url, method: body ? 'POST' : 'GET', headers: { ...headers, 'User-Agent': `ClothCare/${__VERSION__}`, ...(body && { 'Content-Type': 'application/json' }) }, data: body, connectTimeout: 20_000, readTimeout: WAIT });
    let data = r.data;
    if (typeof data === 'string') try { data = JSON.parse(data); } catch { /* an error page */ }
    return { status: r.status, data };
  }
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { ...headers, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(WAIT), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
  return { status: r.status, data: await r.json().catch(() => undefined) };
}

/** Where each one answers. `scripts/worker.js` has the same list for the calls the website hands on. */
const GO = { 'x-opencode-session': talk };
const places: Record<Exclude<ProviderId, 'claude' | 'gemini'>, { ask: (at: string) => string; models?: (at: string) => string; headers: (key: string) => Record<string, string> }> = {
  openai: { ask: () => 'https://api.openai.com/v1/responses', models: () => 'https://api.openai.com/v1/models', headers: (k) => ({ Authorization: `Bearer ${k}` }) },
  azure: { ask: (at) => `https://${at}/openai/v1/responses`, headers: (k) => ({ 'api-key': k }) },
  opencode: { ask: () => 'https://opencode.ai/inference/openai/v1/chat/completions', headers: (k) => ({ Authorization: `Bearer ${k}` }) },
  'opencode-go': { ask: () => 'https://opencode.ai/inference/go/openai/v1/chat/completions', headers: (k) => ({ Authorization: `Bearer ${k}`, ...GO }) },
  cloudflare: { ask: (at) => `https://api.cloudflare.com/client/v4/accounts/${at}/ai/v1/chat/completions`, models: (at) => `https://api.cloudflare.com/client/v4/accounts/${at}/ai/models/search?per_page=200&hide_experimental=true`, headers: (k) => ({ Authorization: `Bearer ${k}` }) },
};
function call(p: Provider, s: Pick<Saved, 'key' | 'at'>, body?: object): Promise<Reply> {
  const place = places[p.id as keyof typeof places];
  if (handedOn(p)) return http(`/ai/${p.id}${body ? '' : '/models'}`, { 'X-Ai-Key': s.key, ...(s.at && { 'X-Ai-At': s.at }), ...(p.id === 'opencode-go' && { 'X-Ai-Talk': talk }) }, body ?? {}, true);
  return http(body ? place.ask(s.at ?? '') : place.models!(s.at ?? ''), place.headers(s.key), body, p.direct);
}

const picture = (b: string) => `data:image/jpeg;base64,${b}`;
/** With `plain`, only what every model takes. The instructions describe the answer too, so it still comes back tidy. */
const bodies = {
  responses: (c: Call, model: string, plain: boolean) => ({
    model, instructions: c.system, store: false, max_output_tokens: 8000,
    input: [{ role: 'user', content: [...c.photos.map((b) => ({ type: 'input_image', image_url: picture(b), detail: 'auto' })), { type: 'input_text', text: c.text }] }],
    ...(!plain && { text: { format: { type: 'json_schema', name: 'answer', schema: c.schema, strict: true } }, ...(/^(gpt-[5-9]|o\d)/.test(model) && { reasoning: { effort: 'low' } }) }),
  }),
  chat: (c: Call, model: string, plain: boolean, most?: number) => ({
    model, ...(most && { max_tokens: most }),
    messages: [{ role: 'system', content: c.system }, { role: 'user', content: [...c.photos.map((b) => ({ type: 'image_url', image_url: { url: picture(b) } })), { type: 'text', text: c.text }] }],
    ...(!plain && { response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: c.schema, strict: true } } }),
  }),
  gemini: (c: Call, model: string, plain: boolean) => ({
    systemInstruction: { parts: [{ text: c.system }] }, contents: [{ role: 'user', parts: [...c.photos.map((data) => ({ inlineData: { mimeType: 'image/jpeg', data } })), { text: c.text }] }],
    ...(!plain && { store: false, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: c.schema, maxOutputTokens: 8000, ...(/gemini-([3-9]|\d\d)/.test(model) && { thinkingConfig: { thinkingLevel: 'LOW' } }) } }),
  }),
};

/** What went wrong, in words that say what to do next. */
function trouble(p: Provider, status: number, data: any): AskError {
  const e = data?.error ?? data?.errors?.[0] ?? data, said = String(e?.message ?? (typeof e === 'string' ? e : '')), code = `${e?.type ?? ''} ${e?.code ?? ''} ${e?.status ?? ''} ${JSON.stringify(e?.details ?? '')}`;
  const all = `${said} ${code}`;
  if (/API_KEY_INVALID|API key not valid|API key expired/i.test(all)) return new AskError('key', `${p.name} didn’t accept this key. Check it, or make a new one.`);
  if (/not available on .{0,40}plan|upgrade to access/i.test(said)) return new AskError('model', `This model needs a paid plan with ${p.name}. Choose another one.`);
  if (status === 402 || /insufficient|credit|balance|billing|payment/i.test(all)) return new AskError('money', `${p.name} says there’s no credit left on this key. Top it up with ${p.to}, or use another key.`);
  if (status === 401 || status === 403) return new AskError('key', /region|country|location/i.test(said) ? `${p.name} isn’t available where you are.` : `${p.name} didn’t accept this key. Check it, or make a new one.`);
  if (status === 429) return new AskError('limit', `You’ve reached ${p.name}’s limit for now. Wait a moment, or choose another model.`);
  if (status === 404) return new AskError('model', p.at ? `${p.name} couldn’t find that. Check the ${p.at.label.toLowerCase()}${p.named ? ` and the ${p.named.label.toLowerCase()}` : ''}.` : `${p.name} doesn’t have this model any more. Choose another one.`);
  if (status === 413) return new AskError('muddle', 'That was too much at once. Try fewer or smaller photos.');
  if (status >= 500) return new AskError('busy', `${p.name} is having trouble right now. Try again in a minute.`);
  return new AskError('muddle', said ? `${p.name} said: ${said.replace(/\s+/g, ' ').slice(0, 180)}` : `${p.name} didn’t understand that. Try another model.`);
}
const refused = (p: Provider) => new AskError('refused', `${p.name} wouldn’t answer that. Try another photo, or say it differently.`);

async function claude(p: Provider, s: Saved, c: Call, plain: boolean): Promise<string> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // Meant for exactly this: the key belongs to the person at the screen.
  const client = new Anthropic({ apiKey: s.key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: WAIT });
  try {
    const r = await client.beta.messages.create({
      model: s.model, max_tokens: 8000, system: c.system,
      messages: [{ role: 'user', content: [...c.photos.map((data) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data } })), { type: 'text', text: c.text }] }],
      ...(!plain && { output_config: { effort: 'low' as const, format: { type: 'json_schema' as const, schema: c.schema as Record<string, unknown> } } }),
      // If the model declines something harmless by mistake, another one of theirs has a look.
      ...(/^claude-(fable-5-[12]|opus-5(-[56])?|sonnet-5-[56])$/.test(s.model) && { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const }),
    });
    if (r.stop_reason === 'refusal') throw refused(p);
    // Rare, and asking again without the strict form can work.
    if ((r.stop_reason as string) === 'schema_enforcement_failed') return '';
    return r.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionError) throw new TypeError(e.message);
    if (e instanceof Anthropic.APIError) throw Object.assign(trouble(p, e.status ?? 500, e.error), { status: e.status });
    throw e;
  }
}

async function send({ provider: p, saved: s }: Ai, c: Call, plain: boolean): Promise<string> {
  if (p.id === 'claude') return claude(p, s, c, plain);
  const good = (r: Reply) => { if (r.status < 200 || r.status > 299) throw Object.assign(trouble(p, r.status, r.data), { status: r.status }); return r.data; };
  if (p.id === 'gemini') {
    const d = good(await http(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.model)}:generateContent`, { 'x-goog-api-key': s.key }, bodies.gemini(c, s.model, plain), true));
    const one = d?.candidates?.[0];
    if (d?.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCKLIST|SPII/.test(one?.finishReason ?? '')) throw refused(p);
    return (one?.content?.parts ?? []).map((x: any) => (x.thought ? '' : x.text ?? '')).join('');
  }
  if (p.id === 'openai' || p.id === 'azure') {
    const d = good(await call(p, s, bodies.responses(c, s.model, plain))), parts = (d?.output ?? []).flatMap((o: any) => (o.type === 'message' ? o.content ?? [] : []));
    if (parts.some((x: any) => x.type === 'refusal')) throw refused(p);
    return parts.map((x: any) => (x.type === 'output_text' ? x.text : '')).join('');
  }
  // Workers AI stops after 256 tokens unless told otherwise.
  const d = good(await call(p, s, bodies.chat(c, s.model, plain, p.id === 'cloudflare' ? 4000 : undefined))), m = d?.choices?.[0]?.message;
  if (m?.refusal) throw refused(p);
  return Array.isArray(m?.content) ? m.content.map((x: any) => x.text ?? '').join('') : typeof m?.content === 'object' && m.content ? JSON.stringify(m.content) : String(m?.content ?? '');
}

/** Asks one question. The answer always has the shape that was asked for, or this throws an `AskError` that can be shown as it is. */
export async function ask<S extends Schema>(with_: Ai, q: Question<S>): Promise<Got<S>> {
  const p = with_.provider, schema = strict(q.schema);
  const c: Call = { system: `${q.system}\n\nAnswer with one JSON object and nothing else. It follows this JSON Schema: ${JSON.stringify(schema)}`, text: q.text, photos: (q.photos ?? []).map((x) => base64(x.data)), schema };
  let last: unknown;
  for (const plain of [false, true]) {
    try {
      const got = dig(await send(with_, c, plain));
      if (got) return fit(q.schema, got) as Got<S>;
    } catch (e) {
      if (e instanceof AskError) {
        // Not every model knows strict answers. If that may be what it tripped over, ask in a simpler way.
        if ((e as { status?: number }).status === 400 && e.kind === 'muddle' && !plain) { last = e; continue; }
        throw plain && last ? last : e;
      }
      if (e instanceof DOMException && /Timeout|Abort/.test(e.name) || /timed? ?out/i.test(String((e as Error)?.message))) throw new AskError('busy', `${p.name} took too long to answer. Try again, or choose a faster model.`);
      throw new AskError('offline', navigator.onLine === false ? 'You’re offline. This needs a connection.' : `${p.name} couldn’t be reached. Check your connection and try again.`);
    }
  }
  throw last ?? new AskError('muddle', `${p.name} gave an answer that couldn’t be read. Try again, or choose another model.`);
}

export interface Model { id: string; label: string }
/** Those to start with, best first, as far as the list has them. */
const first: Partial<Record<ProviderId, string[]>> = {
  claude: ['claude-opus-5-6', 'claude-opus-5-5', 'claude-sonnet-5-6'], gemini: ['gemini-3.8-flash', 'gemini-flash-latest'], openai: ['gpt-6-luna', 'gpt-6.1-terra'],
  opencode: ['gpt-6-luna', 'gemini-3.8-flash', 'claude-haiku-5-5'], 'opencode-go': ['gpt-6-luna', 'gemini-3.8-flash', 'qwen3.8-flash', 'glm-5.3-flash'], cloudflare: ['@cf/mistralai/mistral-small-3.1-24b-instruct', '@cf/qwen/qwen3.8-27b', '@cf/google/gemma-4-26b-a4b-it'],
};
export const choose = (id: ProviderId, list: Model[], had?: string) => list.find((m) => m.id === had)?.id ?? first[id]?.find((x) => list.some((m) => m.id === x)) ?? list.find((m) => /flash|mini|luna/.test(m.id))?.id ?? list[0]?.id;

/** The models on this key that can look at a picture. */
export async function models(id: ProviderId, s: Pick<Saved, 'key' | 'at'>): Promise<Model[]> {
  const p = providerOf(id);
  const sorted = (l: Model[]) => l.sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
  const good = (r: Reply) => { if (r.status < 200 || r.status > 299) throw trouble(p, r.status, r.data); return r.data; };
  try {
    if (id === 'claude') {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      try {
        const page = await new Anthropic({ apiKey: s.key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 20_000 }).models.list({ limit: 100 });
        return page.data.filter((m) => m.lifecycle !== 'retired' && m.capabilities?.image_input?.supported !== false).map((m) => ({ id: m.id, label: m.display_name }));
      } catch (e) { if (e instanceof Anthropic.APIError && e.status) throw trouble(p, e.status, e.error); throw e; }
    }
    if (id === 'gemini') {
      const d = good(await http('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { 'x-goog-api-key': s.key }, undefined, true));
      return sorted((d?.models ?? []).filter((m: any) => m.supportedGenerationMethods?.includes('generateContent') && /^models\/gemini-/.test(m.name) && !/tts|audio|image|live|embed|robot|computer|research|preview-\d|-\d{3}$/.test(m.name)).map((m: any) => ({ id: m.name.slice(7), label: m.displayName ?? m.name.slice(7) })));
    }
    if (id === 'opencode' || id === 'opencode-go') {
      const d = good(await http(`https://opencode.ai/inference/${id === 'opencode-go' ? 'go/' : ''}v1/models`, {}, undefined, true)), usd = (n: unknown) => (typeof n === 'number' ? `$${n < 1 ? n.toFixed(2) : n}` : '');
      // The free ones only answer OpenCode itself.
      return sorted((d?.data ?? []).filter((m: any) => m.type === 'chat' && m.modalities?.input?.some((x: string) => /image/.test(x)) && !/-free$|-pro$/.test(m.id)).map((m: any) => { const c = m.cost?.text, a = usd(c?.input?.price), b = usd(c?.output?.price ?? c?.output); return { id: m.id, label: id === 'opencode' && a && b ? `${m.id} (${a} in, ${b} out)` : m.id }; }));
    }
    if (id === 'openai') return sorted((good(await call(p, s))?.data ?? []).map((m: any) => m.id as string).filter((x: string) => /^(gpt-(4\.1|4o|[5-9])|o\d)/.test(x) && !/audio|realtime|transcribe|tts|image|search|codex|instruct|chat|-pro|\d{4}-\d\d-\d\d/.test(x)).map((x: string) => ({ id: x, label: x })));
    if (id === 'cloudflare') return sorted((good(await call(p, s))?.result ?? []).filter((m: any) => { const has = (k: string) => m.properties?.find((x: any) => x.property_id === k)?.value; return m.task?.name === 'Text Generation' && String(has('vision')) === 'true' && !has('planned_deprecation_date') && !/llama-3\.2/.test(m.name); }).map((m: any) => ({ id: m.name, label: m.name.replace(/^@cf\//, '') })));
    return [];
  } catch (e) {
    if (e instanceof AskError) throw e;
    throw new AskError('offline', navigator.onLine === false ? 'You’re offline. This needs a connection.' : `${p.name} couldn’t be reached. Check your connection and try again.`);
  }
}

/** Shows it a plain blue square and asks for the colour: the key works, the model answers, and it can see. */
export async function tryOut(with_: Ai): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#1E4FD8'; g.fillRect(0, 0, 96, 96);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.9));
  const { colour } = await ask(with_, { system: 'You look at pictures and name what you see.', text: 'Which colour fills this picture?', photos: [{ type: 'image/jpeg', data: await blob!.arrayBuffer() }], schema: thing({ colour: oneOf(['red', 'green', 'blue', 'yellow', 'black', 'white']) }) });
  if (colour !== 'blue') throw new AskError('model', `This model answered, but it doesn’t seem to see pictures. Choose another one.`);
}
