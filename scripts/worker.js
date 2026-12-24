const bytes = (s) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
const safe = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
const open = { 'Access-Control-Allow-Origin': '*' };

/**
 * Serves the website from memory, the Android app from storage, and hands assistants on to the MCP server.
 * `files` maps a path to [type, tag, content, 1 if the content is base64].
 */
export const site = (files, mcp, get = (...a) => fetch(...a)) => ({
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
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { ...safe, Allow: 'GET, HEAD' } });
    if (path === '/index.html') return new Response(null, { status: 308, headers: { ...safe, Location: '/' + url.search } });
    if (path === '/ClothCare.apk') {
      const { value, metadata } = await env.DOWNLOADS.getWithMetadata('ClothCare.apk', { type: 'stream', cacheTtl: 300 });
      if (!value) return new Response('Not found', { status: 404, headers: safe });
      return new Response(req.method === 'HEAD' ? null : value, { headers: { ...safe, 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': String(metadata.size), 'Content-Disposition': `attachment; filename="ClothCare-${metadata.version}.apk"`, 'Cache-Control': 'public, max-age=300' } });
    }
    if (!Object.hasOwn(files, path)) {
      if (path.startsWith('/assets/') || /\.[a-z0-9]+$/i.test(path)) return new Response('Not found', { status: 404, headers: safe });
      path = '/index.html';
    }
    const [type, tag, body, binary] = files[path];
    const headers = { ...safe, 'Content-Type': type, ETag: tag, 'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : path === '/sw.js' ? 'no-cache' : 'public, max-age=0, must-revalidate' };
    if ((req.headers.get('If-None-Match') ?? '').includes(tag)) return new Response(null, { status: 304, headers });
    return new Response(req.method === 'HEAD' ? null : binary ? bytes(body) : body, { headers });
  },
});
