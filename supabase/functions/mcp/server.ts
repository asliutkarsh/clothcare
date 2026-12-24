import { createMcpHandler } from '@modelcontextprotocol/server';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { wardrobeServer } from './tools';
import { Wardrobe, type Ask } from './wardrobe';

export interface Setup {
  /** The Supabase project, which signs people in and keeps their wardrobes. */
  url: string;
  /** Names the project. It is public. */
  apikey: string;
  /** The address people give their assistant. */
  resource: string;
  version: string;
  keys?: JWTVerifyGetKey;
  fetch?: typeof fetch;
}

/** The MCP server: checks who is asking, then answers with their wardrobe. It keeps nothing itself. */
export function mcp({ url, apikey, resource, version, keys = createRemoteJWKSet(new URL(`${url}/auth/v1/.well-known/jwks.json`)), fetch: get = fetch }: Setup) {
  const about = new URL(resource);
  about.pathname = `/.well-known/oauth-protected-resource${about.pathname}`;
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': '*, Authorization', 'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id', 'Access-Control-Max-Age': '86400' };
  const answer = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
  const stranger = (why?: string) => answer(401, { error: why ? 'invalid_token' : 'unauthorized', error_description: why ?? 'Sign in to ClothCare first.' }, { 'WWW-Authenticate': `Bearer ${why ? `error="invalid_token", error_description="${why}", ` : ''}resource_metadata="${about}"` });

  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return answer(204, null);
    // Tells an assistant where people sign in.
    if (new URL(req.url).pathname.endsWith('/oauth-protected-resource')) return answer(200, { resource, authorization_servers: [`${url}/auth/v1`], bearer_methods_supported: ['header'], scopes_supported: ['email'], resource_name: 'ClothCare', resource_documentation: new URL('/connect', resource).href }, { 'Cache-Control': 'public, max-age=3600' });

    const token = req.headers.get('Authorization')?.match(/^Bearer +(\S+)$/i)?.[1];
    if (!token) return stranger();
    const claims = await jwtVerify(token, keys, { issuer: `${url}/auth/v1`, audience: 'authenticated' }).then((r) => r.payload, () => undefined);
    // Only tokens made for a connected app count. The one the ClothCare app itself uses can do more, so it doesn't belong here.
    if (!claims?.sub || typeof claims.client_id !== 'string') return stranger('Sign in again.');
    const ask: Ask = (path, init) => get(`${url}${path}`, { ...init, headers: { apikey, Authorization: `Bearer ${token}`, ...init?.headers } });
    const on = await ask('/rest/v1/rpc/connected').then((r) => (r.ok ? (r.json() as Promise<boolean>) : r.status < 500 ? false : undefined), () => undefined);
    if (on === undefined) return answer(503, { error: 'unavailable', error_description: 'ClothCare can’t be reached right now.' }, { 'Retry-After': '30' });
    if (!on) return stranger('This app was disconnected.');

    const me = claims.sub, handler = createMcpHandler(() => wardrobeServer(version, () => Wardrobe.open(ask, me)));
    const res = await handler.fetch(req, { authInfo: { token, clientId: claims.client_id, scopes: [] } });
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  };
}
