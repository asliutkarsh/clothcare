// Writes the public pages out as plain HTML next to dist/index.html, with robots.txt and sitemap.xml. Runs at the end of `npm run build`.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const out = resolve('node_modules/.cache/written');
await build({ logLevel: 'warn', build: { ssr: 'src/written.tsx', outDir: out, emptyOutDir: true, copyPublicDir: false } });
const { open, site, write } = await import(pathToFileURL(`${out}/written.js`).href);
const shell = readFileSync('dist/index.html', 'utf8'), css = readdirSync('dist/assets').find((f) => /^Landing-.*\.css$/.test(f));
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const swap = (html, find, put) => { if (html.split(find).length !== 2) throw new Error(`index.html should have ${find} once.`); return html.replace(find, () => put); };

for (const [at, { file, title, about }] of Object.entries(open)) {
  // Hidden for people who have been here before, and then a lazy picture isn't loaded at all.
  const body = write(at).replaceAll('loading="eager"', 'loading="lazy"').replace(/<link rel="preload"[^>]*>/g, '');
  // Pictures get their names in two separate builds, so make sure they agree.
  for (const [, f] of body.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) if (!existsSync(`dist${f}`)) throw new Error(`${at} points to ${f}, which isn't there.`);
  let html = shell;
  for (const [name, value] of [['title', title], ['description', about]]) html = html.replace(new RegExp(`(<meta (?:property="og:|name=")${name}" content=")[^"]*`, 'g'), (_, a) => a + attr(value));
  html = html.replace(/<title>[^<]*/, () => `<title>${attr(title)}`).replace(/(<meta property="og:url" content=")[^"]*/, (_, a) => a + site + at);
  html = swap(html, '</head>', `  <link rel="canonical" href="${site}${at}" />${at === '/' ? `\n    <link rel="stylesheet" crossorigin href="/assets/${css}">\n    <noscript><style>.land .lhero * { visibility: visible !important; }</style></noscript>` : ''}\n  </head>`);
  html = swap(html, '<div id="root"></div>', `<div id="written" data-for="${at}">${body}</div>\n    <div id="root"></div>`);
  writeFileSync(`dist/${file}`, html);
}
writeFileSync('dist/robots.txt', `User-agent: *\nDisallow: /ai/\nDisallow: /connect/allow\nDisallow: /signed-in\n\nSitemap: ${site}/sitemap.xml\n`);
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.keys(open).map((at) => `  <url><loc>${site}${at}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`Wrote ${Object.values(open).map((p) => p.file).join(', ')}, robots.txt and sitemap.xml.`);
