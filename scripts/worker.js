const bytes = (s) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
const safe = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
const open = { 'Access-Control-Allow-Origin': '*' };

/** AI companies that don't answer web pages. A call with the person's own key is handed on to one of these fixed addresses, and nothing is kept or written down. See src/lib/ask.ts. */
const bearer = (key) => ({ Authorization: `Bearer ${key}` });
const helpers = {
  openai: { ask: () => 'https://api.openai.com/v1/responses', models: () => 'https://api.openai.com/v1/models', headers: bearer },
  azure: { at: /^[a-z0-9][a-z0-9-]*\.(openai|services\.ai)\.azure\.com$/, ask: (at) => `https://${at}/openai/v1/responses`, headers: (key) => ({ 'api-key': key }) },
  opencode: { ask: () => 'https://opencode.ai/inference/openai/v1/chat/completions', headers: bearer },
  'opencode-go': { ask: () => 'https://opencode.ai/inference/go/openai/v1/chat/completions', headers: (key, talk) => ({ ...bearer(key), 'x-opencode-session': talk }) },
  cloudflare: { at: /^[0-9a-f]{32}$/, ask: (at) => `https://api.cloudflare.com/client/v4/accounts/${at}/ai/v1/chat/completions`, models: (at) => `https://api.cloudflare.com/client/v4/accounts/${at}/ai/models/search?per_page=200&hide_experimental=true`, headers: bearer },
};
/** Pages that are written out as plain HTML at build time. Everything else starts from index.html. */
const written = { '/': '/welcome.html', '/welcome': '/welcome.html', '/privacy': '/privacy.html', '/terms': '/terms.html' };
const MOST = 12_000_000;
const plain = { ...safe, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const no = (status, message) => new Response(JSON.stringify({ error: { message } }), { status, headers: plain });

async function help(req, url, get) {
  const [, id, list, more] = url.pathname.slice(1).split('/'), to = Object.hasOwn(helpers, id) && helpers[id];
  if (!to || more !== undefined || (list !== undefined && (list !== 'models' || !to.models))) return no(404, 'Not found');
  // Only ClothCare's own pages. Other sites can't send this header without asking first, and they get no answer to that.
  if (req.method !== 'POST' || req.headers.get('Origin') !== url.origin) return no(405, 'Only for ClothCare’s own pages.');
  const key = req.headers.get('X-Ai-Key') ?? '', at = req.headers.get('X-Ai-At') ?? '', talk = req.headers.get('X-Ai-Talk') ?? '';
  if (!/^[\x21-\x7e]{8,400}$/.test(key)) return no(401, 'No key.');
  if (to.at && !to.at.test(at)) return no(400, 'That address isn’t right.');
  if (Number(req.headers.get('Content-Length') ?? 0) > MOST) return no(413, 'Too large.');
  const body = await req.arrayBuffer();
  if (body.byteLength > MOST) return no(413, 'Too large.');
  const headers = { ...to.headers(key, /^[\w-]{1,64}$/.test(talk) ? talk : 'clothcare'), 'User-Agent': 'ClothCare', Accept: 'application/json' };
  const res = await (list ? get(to.models(at), { headers, redirect: 'manual' }) : get(to.ask(at), { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body, redirect: 'manual' })).catch(() => undefined);
  // A redirect would take the key somewhere else.
  if (!res || (res.status >= 300 && res.status < 400)) return no(502, 'No answer.');
  return new Response(res.body, { status: res.status, headers: plain });
}

/**
 * Serves the website from memory, the Android app from storage, and hands assistants on to the MCP server.
 * `files` maps a path to [type, tag, content, 1 if the content is base64].
 */
export const site = (files, mcp, get = (...a) => fetch(...a)) => { let policy; return ({
  /** What a page may load and who it may talk to. Should anything ever slip into a page, it can't send a wardrobe or a key elsewhere. */
  async policy() {
    if (policy) return policy;
    const inline = [...files['/index.html'][2].matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const hashes = await Promise.all(inline.map(async (s) => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))))}'`));
    const { host } = new URL(mcp);
    return (policy = [
      "default-src 'self'", `script-src ${["'self'", ...hashes].join(' ')}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "font-src 'self' data:",
      `connect-src 'self' blob: data: https://${host} wss://${host} https://api.open-meteo.com https://geocoding-api.open-meteo.com https://generativelanguage.googleapis.com https://api.anthropic.com https://opencode.ai`,
      "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
    ].join('; '));
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    let path = url.pathname;
    if (path === '/mcp' || path === '/mcp/') {
      // Someone who opens the address in a browser wants to know what it is.
      if (req.method === 'GET' && (req.headers.get('Accept') ?? '').includes('text/html')) return new Response(null, { status: 302, headers: { ...safe, Location: '/connect' } });
      const headers = new Headers();
      for (const [k, v] of req.headers) if (/^(accept|authorization|content-type|last-event-id|mcp-.+)$/i.test(k)) headers.set(k, v);
      return get(mcp, { method: req.method, headers, body: req.method === 'POST' ? await req.arrayBuffer() : undefined });
    }
    if (path.startsWith('/.well-known/')) {
      if (/^\/\.well-known\/oauth-protected-resource(\/mcp\/?)?$/.test(path)) return get(`${mcp}/oauth-protected-resource`, { method: req.method === 'OPTIONS' ? 'OPTIONS' : 'GET' });
      return new Response('Not found', { status: 404, headers: { ...safe, ...open } });
    }
    if (path.startsWith('/ai/')) return help(req, url, get);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { ...safe, Allow: 'GET, HEAD' } });
    if (path.endsWith('.html')) return new Response(null, { status: 308, headers: { ...safe, Location: (Object.keys(written).find((k) => written[k] === path) ?? '/') + url.search } });
    if (path === '/ClothCare.apk') {
      const { value, metadata } = await env.DOWNLOADS.getWithMetadata('ClothCare.apk', { type: 'stream', cacheTtl: 300 });
      if (!value) return new Response('Not found', { status: 404, headers: safe });
      return new Response(req.method === 'HEAD' ? null : value, { headers: { ...safe, 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': String(metadata.size), 'Content-Disposition': `attachment; filename="ClothCare-${metadata.version}.apk"`, 'Cache-Control': 'public, max-age=300' } });
    }
    // What the button gives, for the Android app to see whether there's something newer. See src/lib/update.ts.
    if (path === '/app.json') {
      const { value, metadata } = await env.DOWNLOADS.getWithMetadata('ClothCare.apk', { type: 'stream', cacheTtl: 300 });
      await value?.cancel();
      if (!metadata?.sha256) return new Response('{}', { status: 404, headers: plain });
      return new Response(req.method === 'HEAD' ? null : JSON.stringify(metadata), { headers: { ...plain, 'Cache-Control': 'public, max-age=300' } });
    }
    if (Object.hasOwn(written, path) && files[written[path]]) path = written[path];
    else if (!Object.hasOwn(files, path)) {
      if (path.startsWith('/assets/') || /\.[a-z0-9]+$/i.test(path)) return new Response('Not found', { status: 404, headers: safe });
      path = '/index.html';
    }
    const [type, tag, body, binary] = files[path];
    const headers = { ...safe, 'Content-Type': type, ETag: tag, 'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : path === '/sw.js' ? 'no-cache' : 'public, max-age=0, must-revalidate' };
    if (path.endsWith('.html')) headers['Content-Security-Policy'] = await this.policy();
    // Someone's own screens are empty for a search engine.
    if (path === '/index.html') headers['X-Robots-Tag'] = 'noindex';
    if ((req.headers.get('If-None-Match') ?? '').includes(tag)) return new Response(null, { status: 304, headers });
    return new Response(req.method === 'HEAD' ? null : binary ? bytes(body) : body, { headers });
  },
}); };
