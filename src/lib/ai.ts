import { useSyncExternalStore } from 'react';
import { native } from './native';

/** People bring a key of their own for the AI features. This is where it lives: in this browser's own storage, and nowhere else. */
export type ProviderId = 'claude' | 'gemini' | 'openai' | 'opencode' | 'opencode-go' | 'azure' | 'cloudflare';

export interface Provider {
  id: ProviderId;
  name: string;
  /** Who the photos and questions go to. */
  to: string;
  about: string;
  /** Where a key comes from. */
  keys: string;
  how: string;
  /** What a key looks like, for the empty field. */
  like: string;
  /** Answers a web page itself. The others only answer apps and servers, so the website hands calls on to them. */
  direct?: boolean;
  /** Something else it needs to know besides the key. */
  at?: { label: string; like: string; hint: string; read: (typed: string) => string | undefined; wrong: string };
  /** The model is a name the person made up, so there is no list to choose from. */
  named?: { label: string; like: string; hint: string };
  /** Worth knowing before using it. */
  note?: string;
}

const host = (typed: string) => { try { return new URL(/^https?:/i.test(typed.trim()) ? typed.trim() : `https://${typed.trim()}`).hostname.toLowerCase(); } catch { return ''; } };

export const providers: Provider[] = [
  { id: 'gemini', name: 'Gemini', to: 'Google', about: 'Google AI Studio', keys: 'https://aistudio.google.com/apikey', how: 'Sign in to Google AI Studio and choose “Create API key”.', like: 'AIza…', direct: true, note: 'Without billing switched on, Google may use what you send to improve its products.' },
  { id: 'claude', name: 'Claude', to: 'Anthropic', about: 'Claude API', keys: 'https://platform.claude.com/settings/keys', how: 'Sign in to the Claude Console and create a key. It’s billed apart from a Claude subscription.', like: 'sk-ant-…', direct: true },
  { id: 'openai', name: 'OpenAI', to: 'OpenAI', about: 'OpenAI API', keys: 'https://platform.openai.com/api-keys', how: 'Sign in to the OpenAI platform and create a key. It’s billed apart from ChatGPT.', like: 'sk-…' },
  { id: 'opencode', name: 'OpenCode', to: 'OpenCode', about: 'Console models', keys: 'https://opencode.ai/console', how: 'Open the Console, then “API keys” in the account menu. “Models only” is enough.', like: 'oc_sk_…', note: 'OpenCode passes what you send on to the maker of the model you choose.' },
  { id: 'opencode-go', name: 'OpenCode Go', to: 'OpenCode', about: 'The Go subscription', keys: 'https://opencode.ai/console', how: 'Open the Console, then “API keys” in the account menu.', like: 'oc_sk_…', note: 'OpenCode says Go is meant for coding agents, and that it watches for other uses. ClothCare says honestly that it’s ClothCare, so OpenCode may limit your key. The other OpenCode option doesn’t have this rule.' },
  {
    id: 'azure', name: 'Azure', to: 'Microsoft', about: 'Azure OpenAI and Foundry', keys: 'https://ai.azure.com', how: 'Open your project in Microsoft Foundry. The address, key and deployment name are next to each other.', like: 'The key of your resource',
    at: { label: 'Address', like: 'https://my-resource.openai.azure.com', hint: 'Your resource’s own address.', wrong: 'Use the address that ends in openai.azure.com or services.ai.azure.com.', read: (t) => { const h = host(t); return /^[a-z0-9][a-z0-9-]*\.(openai|services\.ai)\.azure\.com$/.test(h) ? h : undefined; } },
    named: { label: 'Deployment name', like: 'my-gpt', hint: 'The name you gave the model. It has to be one that can see pictures.' },
  },
  {
    id: 'cloudflare', name: 'Cloudflare', to: 'Cloudflare', about: 'Workers AI', keys: 'https://dash.cloudflare.com/profile/api-tokens', how: 'Create a token with the “Workers AI” permission.', like: 'An API token',
    at: { label: 'Account ID', like: '32 letters and digits', hint: 'In the Cloudflare dashboard, on the Workers & Pages page.', wrong: 'An account ID is 32 letters and digits.', read: (t) => t.trim().toLowerCase().match(/^[0-9a-f]{32}$/)?.[0] },
  },
];
export const providerOf = (id: ProviderId) => providers.find((p) => p.id === id)!;
/** Calls that go by way of ClothCare's own address, because the company doesn't answer web pages. The Android app never needs to. */
export const handedOn = (p: Provider) => !p.direct && !native;

export interface Saved { key: string; model: string; /** The resource or account it belongs to, for those that need one. */ at?: string }
interface Keep { use?: ProviderId; keys: Partial<Record<ProviderId, Saved>> }

const SPOT = 'ai-keys';
const listeners = new Set<() => void>();
let text: string | null | undefined, now: Keep = { keys: {} };
const stored = () => { try { return localStorage.getItem(SPOT); } catch { return null; } };
/** The same object until something changes, which is what React wants. */
function keep(): Keep {
  const t = stored();
  if (t !== text) {
    text = t;
    try { const k = JSON.parse(t ?? '{}') as Partial<Keep>; now = { use: k.use, keys: k.keys ?? {} }; } catch { now = { keys: {} }; }
  }
  return now;
}
const put = (next: Keep) => {
  try { if (Object.keys(next.keys).length) localStorage.setItem(SPOT, JSON.stringify(next)); else localStorage.removeItem(SPOT); } catch { throw new Error('This browser doesn’t let ClothCare keep the key. It may be a private window.'); }
  listeners.forEach((f) => f());
};

export interface Ai { provider: Provider; saved: Saved }
/** What the AI features use, or nothing while they are off. */
export const ai = (): Ai | undefined => { const { use, keys } = keep(), saved = use && keys[use]; return use && saved && providers.some((p) => p.id === use) ? { provider: providerOf(use), saved } : undefined; };
export const savedKey = (id: ProviderId) => keep().keys[id];
export const useKey = (id: ProviderId, saved: Saved) => put({ use: id, keys: { ...keep().keys, [id]: saved } });
export const forgetKey = (id: ProviderId) => { const { use, keys } = keep(), { [id]: _, ...rest } = keys; put({ use: use === id ? undefined : use, keys: rest }); };
export const switchOff = () => put({ ...keep(), use: undefined });
/** For when a wardrobe leaves this device. */
export const forgetKeys = () => { try { put({ keys: {} }); } catch { /* nothing was kept here */ } };

const subscribe = (f: () => void) => {
  const other = (e: StorageEvent) => { if (e.key === SPOT || e.key === null) f(); };
  listeners.add(f); addEventListener('storage', other);
  return () => { listeners.delete(f); removeEventListener('storage', other); };
};
export const useKeys = () => useSyncExternalStore(subscribe, keep);
export const useAi = (): Ai | undefined => { useKeys(); return ai(); };
