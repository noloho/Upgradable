// Supabase Edge Function entry ("game"). Built into supabase/functions/game/index.ts by `npm run build:server`.

import { handle } from './core';
import { restStore } from './store-rest';

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Promise<Response>): void };

function secretKey(): string {
  // optional own secret (Edge Functions → Secrets), e.g. if the project's built-in keys do not work
  const own = Deno.env.get('GAME_DB_KEY');
  if (own) return own;
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    if (keys.default) return keys.default;
  } catch {
    /* fall back to the legacy key */
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

const store = restStore(Deno.env.get('SUPABASE_URL') ?? '', secretKey());

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, content-encoding',
};

const MAX_BODY = 4 * 1024 * 1024;

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const raw = new Uint8Array(await req.arrayBuffer());
  if (raw.length > MAX_BODY) throw new Error('too big');
  let bytes = raw;
  if (req.headers.get('content-encoding') === 'gzip') {
    const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    if (bytes.length > 8 * MAX_BODY) throw new Error('too big');
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405, headers: CORS });
  let reply: Record<string, unknown>;
  let status = 200;
  try {
    const body = await readBody(req);
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null;
    reply = await handle(body, { ip, now: Date.now() }, store);
    if (reply.error) status = reply.error === 'unknown_player' ? 404 : reply.error === 'busy' ? 409 : 400;
  } catch (e) {
    console.error(e);
    // short cause for debugging (e.g. "db 401"), no details of the data
    reply = { error: 'server', detail: String((e as Error)?.message ?? e).slice(0, 40) };
    status = 500;
  }
  return new Response(JSON.stringify(reply), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
});
