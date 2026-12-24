/** Calls Cloudflare or Supabase. Tokens come from the environment, or from a proxy that adds them. */
export async function api(url, init = {}, token) {
  const res = await fetch(url, { signal: AbortSignal.timeout(90_000), ...init, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...init.headers } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) throw new Error(`${init.method ?? 'GET'} ${new URL(url).pathname}: ${res.status} ${JSON.stringify(body.errors ?? body.message ?? body).slice(0, 400)}`);
  return body;
}
export const need = (name) => process.env[name] ?? (() => { throw new Error(`Set ${name} first.`); })();
export const cloudflare = (path, init) => api(`https://api.cloudflare.com/client/v4/accounts/${need('CLOUDFLARE_ACCOUNT_ID')}${path}`, init, process.env.CLOUDFLARE_API_TOKEN);
export const supabase = (path, init) => api(`https://api.supabase.com/v1/projects/${process.env.SUPABASE_PROJECT ?? 'bkzjiymddvflrmpjneox'}${path}`, init, process.env.SUPABASE_ACCESS_TOKEN);
