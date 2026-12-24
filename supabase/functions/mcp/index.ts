import { mcp } from './server';

declare const Deno: { serve(handler: (req: Request) => Promise<Response>): void; env: { get(name: string): string | undefined } };
declare const __VERSION__: string;

Deno.serve(mcp({
  url: Deno.env.get('SUPABASE_URL')!,
  apikey: Deno.env.get('CLOTHCARE_KEY') ?? 'sb_publishable_tBNWX5UffdmCgnTa-2Xc0w_XcTKCzm5',
  resource: Deno.env.get('CLOTHCARE_MCP') ?? 'https://clothcare.pages.dev/mcp',
  version: __VERSION__,
}));
