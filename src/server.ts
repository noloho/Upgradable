// Connection to the game server (Supabase Edge Function "game", see server/ and docs/server.md).
//
// With a server, the save lives there: this browser keeps only the transfer code (the player's secret key)
// and a cached copy of the last save the server sent. Every hangar action and every flight goes to the
// server, which applies it with the same rules and answers with the save that counts.

import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { normalizeSave, type SaveData } from './save';
import type { Action } from './rules';
import type { PullResult } from './progress';
import type { Recording } from './run/replay';

export const serverEnabled = !!(SUPABASE_URL && SUPABASE_KEY);

const KEY_STORE = 'upgradable.key';
const CACHE_STORE = 'upgradable.cache.v2';
const ENDPOINT = () => `${SUPABASE_URL.replace(/\/+$/, '').replace(/\/rest\/v1$/, '')}/functions/v1/game`;

export interface Ticket {
  id: string;
  seed: string;
}

export interface Reply {
  error?: string;
  key?: string;
  save?: SaveData;
  name?: string | null;
  ticket?: Ticket | null;
  ok?: boolean;
  pulls?: PullResult[];
  result?: { maxMeters: number; endlessMeters: number; sector: number; credits: number; stardust: number };
}

function read(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function write(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* storage unavailable: works for this visit only */
  }
}

async function gzip(text: string): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function call(body: Record<string, unknown>, compress = false): Promise<Reply> {
  const json = JSON.stringify(body);
  const headers: Record<string, string> = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  let payload: BodyInit = json;
  if (compress) {
    const z = await gzip(json);
    if (z) {
      payload = z as unknown as BodyInit;
      headers['Content-Encoding'] = 'gzip';
    }
  }
  const res = await fetch(ENDPOINT(), { method: 'POST', headers, body: payload });
  let reply: Reply;
  try {
    reply = (await res.json()) as Reply;
  } catch {
    reply = { error: `http_${res.status}` };
  }
  if (!res.ok && !reply.error) reply.error = `http_${res.status}`;
  return reply;
}

export class ServerLink {
  key: string | null = read(KEY_STORE);
  ticket: Ticket | null = null;
  /** Requests in flight; they run one after another so the server sees actions in click order. */
  private chain: Promise<unknown> = Promise.resolve();
  private pending = 0;

  /** Last save the server confirmed (shown at start-up before the server answers). */
  cached(): SaveData | null {
    try {
      const raw = read(CACHE_STORE);
      return raw ? normalizeSave(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  get busy(): boolean {
    return this.pending > 0;
  }

  private queue(f: () => Promise<Reply>): Promise<Reply> {
    this.pending++;
    const p = this.chain.then(f, f).catch((e) => ({ error: 'offline', detail: String(e) }) as Reply);
    this.chain = p;
    return p.finally(() => this.pending--).then((r) => {
      if (r.save) write(CACHE_STORE, JSON.stringify(r.save));
      if (r.ticket !== undefined) this.ticket = r.ticket;
      return r;
    });
  }

  /** Load this browser's player, or create one on the first visit. */
  connect(): Promise<Reply> {
    return this.queue(async () => {
      if (this.key) {
        const r = await call({ op: 'load', key: this.key });
        if (r.error !== 'unknown_player') return r;
        // the code is not known to the server (e.g. database reset): keep it aside, start a new player
        write(KEY_STORE + '.unknown', this.key);
      }
      const r = await call({ op: 'new' });
      if (r.key) {
        this.key = r.key;
        write(KEY_STORE, r.key);
      }
      return r;
    });
  }

  /** Switch this browser to another player by transfer code. The old code stays valid on the server. */
  switchTo(code: string): Promise<Reply> {
    return this.queue(async () => {
      const r = await call({ op: 'load', key: code.trim() });
      if (!r.error) {
        this.key = code.trim();
        write(KEY_STORE, this.key);
      }
      return r;
    });
  }

  act(action: Action): Promise<Reply> {
    return this.queue(() => (this.key ? call({ op: 'act', key: this.key, action }) : Promise.resolve({ error: 'offline' })));
  }

  setName(name: string): Promise<Reply> {
    return this.queue(() => (this.key ? call({ op: 'name', key: this.key, name }) : Promise.resolve({ error: 'offline' })));
  }

  /** Take the ticket for the next flight (null if there is none: then the flight does not count). */
  takeTicket(): Ticket | null {
    const t = this.ticket;
    this.ticket = null;
    return t;
  }

  /** Get a new ticket if there is none (e.g. after a failed request). */
  refreshTicket(): void {
    if (this.ticket || !this.key) return;
    void this.queue(() => call({ op: 'ticket', key: this.key! }));
  }

  finish(ticket: Ticket, rec: Recording, edgeChoice: string): Promise<Reply> {
    return this.queue(() => call({ op: 'finish', key: this.key, ticket: ticket.id, rec, edgeChoice }, true));
  }
}
