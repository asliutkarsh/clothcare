import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import Landing from './landing/Landing';
import { open } from './lib/site';
import { Privacy, Terms } from './screens/Legal';

export { open, site } from './lib/site';
const pages = { '/': <Landing />, '/privacy': <Privacy />, '/terms': <Terms /> } satisfies Record<keyof typeof open, unknown>;
/** The body of a public page. Used at build time by scripts/prerender.mjs. */
export const write = (at: keyof typeof open) => renderToString(<StaticRouter location={at}>{pages[at]}</StaticRouter>);
