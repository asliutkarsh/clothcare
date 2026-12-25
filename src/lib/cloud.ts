import type { GoTrueClient, SupportedStorage } from '@supabase/auth-js';
import { PAGE, type Change, type Server } from '../data/sync';
import { native } from './native';

/**
 * The account side: a Supabase project with the tables in supabase/migrations.
 * The key only names the project. It is meant to be public, and what an account can reach is decided by the rules in the database.
 */
const url: string = import.meta.env.VITE_SUPABASE_URL || 'https://bkzjiymddvflrmpjneox.supabase.co';
const apikey: string = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_tBNWX5UffdmCgnTa-2Xc0w_XcTKCzm5';

/** The account can't be reached. Nothing is wrong, so it is tried again later. */
export class Offline extends Error { constructor() { super('Your account can’t be reached right now. Check your connection and try again.'); } }
/** The sign-in no longer holds, for example after the password was changed elsewhere. */
export class SignedOut extends Error { constructor() { super('Sign in again to carry on syncing.'); } }

const make = (storageKey: string, storage?: SupportedStorage) => import('@supabase/auth-js').then(({ GoTrueClient }) => new GoTrueClient({ url: `${url}/auth/v1`, headers: { apikey }, storageKey, storage, persistSession: true, detectSessionInUrl: false, flowType: 'pkce' }));
let client: Promise<GoTrueClient> | undefined;
/** Loaded when it is first needed, to keep it out of the way of opening the app. */
const auth = () => (client ??= make('clothcare-account').catch((e) => { client = undefined; throw navigator.onLine ? e : new Offline(); }));

const said: Record<string, string> = {
  invalid_credentials: 'That email and password don’t match. If you’ve used Google with this email, choose Continue with Google.',
  user_already_exists: 'There’s already an account with this email. Sign in, or continue with Google.',
  email_exists: 'There’s already an account with this email. Sign in, or continue with Google.',
  weak_password: 'Choose a longer password, at least 8 characters.',
  same_password: 'That’s already your password.',
  email_address_invalid: 'This email address doesn’t look right.',
  validation_failed: 'This email address doesn’t look right.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes, then try again.',
  signup_disabled: 'New accounts are closed at the moment.',
  otp_expired: 'That code doesn’t match, or it has run out. Check it, or ask for a new one.',
  otp_disabled: 'There’s no account with this email yet. Make one in ClothCare first.',
  over_email_send_rate_limit: 'An email is already on its way. Wait a minute before you ask for another.',
  email_address_not_authorized: 'Emails can’t be sent to this address yet. Continue with Google instead.',
  unexpected_failure: 'That didn’t work on our side. Try again in a few minutes, or continue with Google.',
  flow_state_expired: 'That took too long. Try again.',
  flow_state_not_found: 'That took too long. Try again.',
};
/** Says what went wrong in words meant for people, and leaves real faults as they are. */
function explain(e: { name: string; code?: string; status?: number }): Error {
  if (e.name === 'AuthRetryableFetchError') return new Offline();
  if (e.name === 'AuthSessionMissingError' || e.code === 'session_not_found' || e.code === 'refresh_token_not_found') return new SignedOut();
  const text = said[e.code ?? ''];
  return text ? new Error(text) : (e as unknown as Error);
}

export interface User { id: string; email: string; name?: string }
async function enter(how: 'signUp' | 'signInWithPassword', email: string, password: string): Promise<User> {
  const { data, error } = await (await auth())[how]({ email: email.trim(), password });
  if (error) throw explain(error);
  // Without a session the project is waiting for the address to be confirmed.
  if (!data.session || !data.user) throw new Error('Check your email to confirm your address, then sign in.');
  return { id: data.user.id, email: data.user.email! };
}
export const signUp = (email: string, password: string) => enter('signUp', email, password);
export const signIn = (email: string, password: string) => enter('signInWithPassword', email, password);

let codes: Promise<boolean> | undefined;
/** Whether people sign in with a code from an email. The project only confirms addresses once it has a way to send email, so until then it's a password. */
export const byCode = () => (codes ??= fetch(`${url}/auth/v1/settings`, { headers: { apikey } }).then(async (r) => { if (!r.ok) throw new Offline(); return ((await r.json()) as { mailer_autoconfirm?: boolean }).mailer_autoconfirm === false; }).catch(() => { codes = undefined; throw new Offline(); }));
/** Emails a code. The first one also makes the account, except when `visiting` to answer an assistant. */
export async function sendCode(email: string, visiting = false) {
  const { error } = await (await (visiting ? visitors() : auth())).signInWithOtp({ email: email.trim(), options: { shouldCreateUser: !visiting } });
  if (error) throw explain(error);
}
/** Signs in with the code. `fresh` means this made the account. */
export async function takeCode(email: string, token: string, visiting = false): Promise<User & { fresh: boolean }> {
  const c = await (visiting ? visitors() : auth());
  const { data, error } = await c.verifyOtp({ email: email.trim(), token, type: 'email' });
  if (error) throw explain(error);
  if (!data.session || !data.user) throw new Error(said.otp_expired);
  if (visiting) visitor = c;
  const { id, email: address, last_sign_in_at: now, email_confirmed_at: first } = data.user;
  return { id, email: address!, fresh: !!now && !!first && Math.abs(Date.parse(now) - Date.parse(first)) < 5000 };
}

/** Where Google sends people back to: a page on the website, or an address that opens the Android app. */
const back = () => (native ? 'app.clothcare.wardrobe://signed-in' : `${location.origin}/signed-in`);
/** Google's page for choosing an account. With `visiting` it's only to answer an assistant, and this device keeps its own account. */
export async function googlePage(visiting: boolean, email?: string): Promise<string> {
  if (!navigator.onLine) throw new Offline();
  const c = await (visiting ? visitors() : auth());
  const { data, error } = await c.signInWithOAuth({ provider: 'google', options: { redirectTo: back(), skipBrowserRedirect: true, queryParams: email ? { login_hint: email } : { prompt: 'select_account' } } });
  if (error) throw explain(error);
  return data.url!;
}
/** Turns what Google's page sent back into a sign-in. It only works in the browser that asked. */
export async function fromGoogle(visiting: boolean, code: string): Promise<User> {
  const c = await (visiting ? visitors() : auth());
  const { data, error } = await c.exchangeCodeForSession(code);
  if (error) throw error.name === 'AuthPKCECodeVerifierMissingError' ? new Error('That sign-in was started somewhere else. Try again here.') : explain(error);
  if (visiting) visitor = c;
  const { id, email, user_metadata: m } = data.user;
  return { id, email: email!, name: String(m.full_name ?? m.name ?? '') };
}
/** Signs out here only. Other devices stay signed in. */
export const signOut = async () => { await (await auth()).signOut({ scope: 'local' }); };
export async function changePassword(password: string) {
  const { error } = await (await auth()).updateUser({ password });
  if (error) throw explain(error);
}

/** Makes a code that can set a new password once, and ends any earlier one. It can't be read again. */
export const makeCode = async () => (await fine(await call('/rest/v1/rpc/make_recovery_code', { method: 'POST', json: {} }))).json() as Promise<string>;
/** When the account's code was made, or null without one. */
export const codeMade = async () => JSON.parse((await (await fine(await call('/rest/v1/rpc/recovery_code_made', { method: 'POST', json: {} }))).text()) || 'null') as string | null;
/** Sets a new password with a code. Every device has to sign in again. */
export async function recover(address: string, code: string, password: string) {
  let res: Response;
  try { res = await fetch(`${url}/rest/v1/rpc/use_recovery_code`, { method: 'POST', headers: { apikey, 'Content-Type': 'application/json' }, body: JSON.stringify({ address, code, new_password: password }) }); } catch { throw new Offline(); }
  if (res.ok) return;
  if (res.status === 429 || res.status >= 500) throw new Offline();
  const body = await res.text();
  if (body.includes('wrong_code')) throw new Error('That email and code don’t match. A code works once, and a newer one replaces it.');
  if (body.includes('weak_password')) throw new Error('Choose a password of 8 to 72 characters.');
  throw new TypeError(`${res.status}: ${body.slice(0, 300)}`);
}

/** Asks whether this sign-in still holds. A pull can't tell, because an ended sign-in just finds nothing new. */
export async function check() {
  const { error } = await (await auth()).getUser();
  // The account may also be gone, after it was deleted on another device.
  if (error) throw error.status === 401 || error.status === 403 ? new SignedOut() : explain(error);
}

async function call(path: string, init: RequestInit & { json?: unknown } = {}): Promise<Response> {
  const { data, error } = await (await auth()).getSession();
  if (error) throw error.name === 'AuthRetryableFetchError' ? new Offline() : new SignedOut();
  if (!data.session) throw new SignedOut();
  const { json, ...rest } = init;
  const headers: Record<string, string> = { apikey, Authorization: `Bearer ${data.session.access_token}`, ...(json ? { 'Content-Type': 'application/json' } : {}), ...(rest.headers as Record<string, string>) };
  let res: Response;
  try { res = await fetch(`${url}${path}`, { ...rest, headers, body: json ? JSON.stringify(json) : rest.body }); } catch { throw new Offline(); }
  if (res.status === 401) throw new SignedOut();
  // Busy, paused or restarting.
  if (res.status === 429 || res.status >= 500) throw new Offline();
  return res;
}
async function fine(res: Response): Promise<Response> {
  if (res.ok) return res;
  const body = await res.text();
  if (body.includes('Sign in first.')) throw new SignedOut();
  if (body.includes('"54000"')) throw new Error('Your account is full. Delete a few things you no longer need.');
  throw new TypeError(`${res.status} from ${new URL(res.url).pathname}: ${body.slice(0, 300)}`);
}

const folder = '/storage/v1/object';
/** What the sync engine needs from an account. */
export const server = (me: string): Server => ({
  pull: async (seq) => (await fine(await call(`/rest/v1/records?select=kind,id,body,edited,seq&seq=gt.${seq}&order=seq&limit=${PAGE}`))).json() as Promise<(Change & { seq: number })[]>,
  push: async (changes) => (await fine(await call('/rest/v1/rpc/push', { method: 'POST', json: { changes } }))).json() as Promise<{ refused: Change[]; seq: number }>,
  putPhoto: async ({ id, type, data }) => {
    const res = await call(`${folder}/photos/${me}/${id}`, { method: 'POST', body: data, headers: { 'Content-Type': type, 'Cache-Control': 'max-age=31536000' } });
    // Photos never change, so one that is already there is the same one.
    if (!res.ok && /Duplicate|already exists/i.test(await res.clone().text())) return;
    await fine(res);
  },
  getPhoto: async (id) => {
    const res = await call(`${folder}/authenticated/photos/${me}/${id}`);
    if (res.status === 404 || (res.status === 400 && /not.?found/i.test(await res.clone().text()))) return undefined;
    await fine(res);
    return { type: res.headers.get('Content-Type') ?? 'image/jpeg', data: await res.arrayBuffer() };
  },
  dropPhotos: async (ids) => { await fine(await call(`${folder}/photos`, { method: 'DELETE', json: { prefixes: ids.map((id) => `${me}/${id}`) } })); },
});

/** Calls back with the number of the account's latest change whenever another device makes one. Returns a way to stop. */
export async function listen(me: string, heard: (seq: number) => void): Promise<() => void> {
  const { RealtimeClient } = await import('@supabase/realtime-js');
  const socket = new RealtimeClient(`${url.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey }, accessToken: async () => (await (await auth()).getSession()).data.session?.access_token ?? null });
  // The server decides what may be heard when the channel is joined, so it has to know who is asking by then.
  await socket.setAuth();
  socket.channel('account').on('postgres_changes', { event: '*', schema: 'public', table: 'accounts', filter: `user_id=eq.${me}` }, ({ new: row }) => heard((row as { seq?: number }).seq ?? 0)).subscribe();
  return () => { void socket.disconnect(); };
}

/** Deletes the account, its records and its photos. */
export async function deleteAccount(me: string) {
  for (;;) {
    const found = (await (await fine(await call(`${folder}/list/photos`, { method: 'POST', json: { prefix: me, limit: 500 } }))).json()) as { name: string }[];
    if (!found.length) break;
    await server(me).dropPhotos(found.map((f) => f.name));
  }
  await fine(await call('/rest/v1/rpc/delete_account', { method: 'POST', json: {} }));
  await signOut();
}

/** Assistants that may use an account. The project signs them in itself, and the database decides what they can reach. */
export interface App { id: string; name: string; since: string }
export async function apps(): Promise<App[]> {
  const { data, error } = await (await auth()).oauth.listGrants();
  if (error) throw explain(error);
  return data.map((g) => ({ id: g.client.id, name: g.client.name || 'An app', since: g.granted_at }));
}
/** Takes effect at once: the app's sessions end with it. */
export async function disconnect(id: string) {
  const { error } = await (await auth()).oauth.revokeGrant({ clientId: id });
  if (error) throw explain(error);
}

/** Someone who signs in only to answer a request. It is kept apart from the wardrobe on this device, and forgotten when the page closes. */
let visitor: GoTrueClient | undefined;
const answering = async () => visitor ?? auth();
const seen = new Map<string, string>();
/** Only the half-finished step of a Google sign-in survives leaving the page, and only in this tab. */
const place = (key: string) => (key.endsWith('-code-verifier') ? sessionStorage : { getItem: (k: string) => seen.get(k) ?? null, setItem: (k: string, v: string) => void seen.set(k, v), removeItem: (k: string) => void seen.delete(k) });
let visiting: Promise<GoTrueClient> | undefined;
const visitors = () => (visiting ??= make('clothcare-visit', { getItem: (k) => place(k).getItem(k), setItem: (k, v) => place(k).setItem(k, v), removeItem: (k) => place(k).removeItem(k) }).catch((e) => { visiting = undefined; throw navigator.onLine ? e : new Offline(); }));
export async function visit(email: string, password: string) {
  const c = await visitors();
  const { error } = await c.signInWithPassword({ email: email.trim(), password });
  if (error) throw explain(error);
  visitor = c;
}
export type Request = { kind: 'signed-out' } | { kind: 'gone' } | { kind: 'agreed'; to: string } | { kind: 'ask'; app: string; back: string; email: string };
/** What an app is asking for. `agreed` means the answer was yes before, so there's nothing to ask. */
export async function readRequest(id: string): Promise<Request> {
  const c = await answering();
  if (!(await c.getSession()).data.session) return { kind: 'signed-out' };
  const { data, error } = await c.oauth.getAuthorizationDetails(id);
  if (error) {
    if (error.name === 'AuthRetryableFetchError') throw new Offline();
    if (error.status === 401 || error.status === 403) return { kind: 'signed-out' };
    return { kind: 'gone' };
  }
  return 'redirect_url' in data ? { kind: 'agreed', to: data.redirect_url } : { kind: 'ask', app: data.client.name || 'An app', back: data.redirect_uri, email: data.user.email };
}
export async function answerRequest(id: string, yes: boolean): Promise<string> {
  const { oauth } = await answering();
  const { data, error } = await (yes ? oauth.approveAuthorization(id, { skipBrowserRedirect: true }) : oauth.denyAuthorization(id, { skipBrowserRedirect: true }));
  if (error) throw error.name === 'AuthRetryableFetchError' ? new Offline() : new Error('This request has run out. Go back to the app and connect again.');
  return data.redirect_url;
}
