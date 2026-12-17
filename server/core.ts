// Game server: owns every player's save. Runs in a Supabase Edge Function (server/edge.ts) and, for tests,
// in Node with an in-memory store (tools/server-test.ts).
//
// A player is identified by a secret transfer code (the "key"). Only its SHA-256 hash is stored.
// The browser never writes the save: it sends actions (buy, pull, …) and flight recordings, and the server
// applies them with the same rules code and sends back the result.

import { newSave, type SaveData } from '../src/save';
import { applyAction, cleanName, completion, edgeRuns, type Action } from '../src/rules';
import { applyRun, migrateSave } from '../src/progress';
import { replay, STEP, type Recording } from '../src/run/replay';
import { EDGE_Y } from '../src/run/run';
import { unitsToMeters } from '../src/data/layers';
import type { EdgeChoice } from '../src/run/run';

export interface Ticket {
  id: string;
  seed: string;
  /** ms since epoch */
  issued: number;
}

export interface ScoreRow {
  board: 'height' | 'endless';
  score: number;
  run: number;
  sector: number | null;
}

export interface PlayerRow {
  id: string;
  save: SaveData;
  rev: number;
  name: string | null;
  ticket: Ticket | null;
  /** Scores of the last flight, waiting for the player to choose a name. */
  pending: ScoreRow[] | null;
}

export interface PlayerPatch {
  save?: SaveData;
  name?: string | null;
  ticket?: Ticket | null;
  pending?: ScoreRow[] | null;
  completion?: number;
  edge_runs?: number | null;
}

export interface Store {
  findPlayer(keyHash: string): Promise<PlayerRow | null>;
  createPlayer(keyHash: string, save: SaveData, ip: string | null): Promise<PlayerRow>;
  /** Players created from this IP since `sinceMs`. */
  playersFromIp(ip: string, sinceMs: number): Promise<number>;
  /** Write the patch only if the row still has `p.rev` (optimistic locking). True on success. */
  updatePlayer(p: PlayerRow, patch: PlayerPatch): Promise<boolean>;
  nameTaken(name: string, exceptId: string): Promise<boolean>;
  insertScores(playerId: string, name: string, rows: ScoreRow[]): Promise<void>;
}

export interface Ctx {
  ip: string | null;
  now: number;
}

export type Reply = Record<string, unknown> & { error?: string };

const EDGE_METERS = unitsToMeters(EDGE_Y);
/** Most new players per IP and hour. */
const NEW_PER_IP_HOUR = 30;
/** A flight must not be faster in real time than in game time (pausing only adds); this much slack. */
const TIME_SLACK_S = 3;
/** A ticket is valid this long. */
const TICKET_MAX_AGE_MS = 6 * 3600 * 1000;

function randomId(bytes: number): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hashKey(key: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('upgradable:' + key));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}

function newTicket(now: number): Ticket {
  return { id: randomId(12), seed: randomId(16), issued: now };
}

const publicTicket = (t: Ticket | null) => (t ? { id: t.id, seed: t.seed } : null);

function view(p: PlayerRow, extra: Record<string, unknown> = {}): Reply {
  return { save: p.save, name: p.name, ...extra };
}

function summary(p: PlayerPatch, save: SaveData): PlayerPatch {
  return { ...p, save, completion: completion(save), edge_runs: edgeRuns(save) };
}

function scoresOf(r: { maxMeters: number; endless: boolean; endlessMeters: number; sector: number }, runNo: number): ScoreRow[] {
  const out: ScoreRow[] = [];
  if (r.maxMeters >= 1) out.push({ board: 'height', score: Math.round(Math.min(r.maxMeters, EDGE_METERS)), run: runNo, sector: null });
  if (r.endless && r.endlessMeters >= 1) out.push({ board: 'endless', score: Math.round(r.endlessMeters), run: runNo, sector: r.sector });
  return out;
}

/**
 * Read-modify-write with optimistic locking: `f` gets a fresh copy of the player and returns the patch
 * (or a reply to stop). Retried a few times if another request changed the player in between.
 */
type Change = { patch: PlayerPatch; reply: (p: PlayerRow) => Reply };
const isChange = (x: Change | Reply): x is Change => 'patch' in x && typeof (x as Change).reply === 'function';

async function mutate(store: Store, keyHash: string, f: (p: PlayerRow, save: SaveData) => Promise<Change | Reply> | Change | Reply): Promise<Reply> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const p = await store.findPlayer(keyHash);
    if (!p) return { error: 'unknown_player' };
    const save = structuredClone(p.save);
    migrateSave(save);
    const out = await f(p, save);
    if (!isChange(out)) return out;
    if (await store.updatePlayer(p, out.patch)) {
      const next: PlayerRow = { ...p, ...out.patch, rev: p.rev + 1 } as PlayerRow;
      return out.reply(next);
    }
  }
  return { error: 'busy' };
}

export async function handle(body: Record<string, unknown>, ctx: Ctx, store: Store): Promise<Reply> {
  const op = body.op;

  if (op === 'new') {
    if (ctx.ip && (await store.playersFromIp(ctx.ip, ctx.now - 3600_000)) >= NEW_PER_IP_HOUR) return { error: 'rate_limited' };
    const key = randomId(18);
    const p = await store.createPlayer(await hashKey(key), newSave(), ctx.ip);
    const ticket = newTicket(ctx.now);
    await store.updatePlayer(p, { ticket });
    return view(p, { key, ticket: publicTicket(ticket) });
  }

  if (typeof body.key !== 'string' || body.key.length < 10 || body.key.length > 100) return { error: 'bad_request' };
  const keyHash = await hashKey(body.key.trim());

  switch (op) {
    case 'load':
      // also hands out a fresh flight ticket
      return mutate(store, keyHash, (_p, save) => {
        const ticket = newTicket(ctx.now);
        return { patch: summary({ ticket }, save), reply: (n) => view(n, { ticket: publicTicket(ticket) }) };
      });

    case 'act':
      return mutate(store, keyHash, (p, save) => {
        const action = body.action as Action;
        if (action?.type === 'wipe') {
          const fresh = newSave();
          fresh.playerName = p.name ?? '';
          return { patch: summary({ pending: null }, fresh), reply: (n) => view(n, { ok: true }) };
        }
        const res = applyAction(save, action);
        if (!res.ok) return view(p, { ok: false });
        return { patch: summary({}, save), reply: (n) => view(n, { ok: true, pulls: res.pulls }) };
      });

    case 'ticket':
      return mutate(store, keyHash, () => {
        const ticket = newTicket(ctx.now);
        return { patch: { ticket }, reply: () => ({ ticket: publicTicket(ticket) }) };
      });

    case 'finish':
      return mutate(store, keyHash, async (p, save) => {
        const t = p.ticket;
        if (!t || t.id !== body.ticket || ctx.now - t.issued > TICKET_MAX_AGE_MS) return { error: 'bad_ticket' };
        const edgeChoice: EdgeChoice = body.edgeChoice === 'endless' ? 'endless' : 'ask';
        let flight;
        try {
          flight = replay(save, { seed: t.seed, edgeChoice }, body.rec as Recording);
        } catch (e) {
          return { error: 'bad_flight', detail: String((e as Error)?.message ?? e) };
        }
        const gameSeconds = flight.steps * STEP;
        if ((ctx.now - t.issued) / 1000 < gameSeconds - TIME_SLACK_S) return { error: 'too_fast' };
        const r = flight.result;
        applyRun(save, r);
        const scores = scoresOf(r, save.stats.runs);
        const ticket = newTicket(ctx.now);
        const patch = summary({ ticket, pending: p.name ? null : scores }, save);
        return {
          patch,
          reply: (n) => {
            const result = { maxMeters: r.maxMeters, endlessMeters: r.endlessMeters, sector: r.sector, credits: r.credits, stardust: r.stardust };
            return view(n, { result, scores, ticket: publicTicket(ticket) });
          },
        };
      }).then(async (reply) => {
        // scores go on the board after the save is stored, under the player's current name
        const scores = reply.scores as ScoreRow[] | undefined;
        if (scores?.length && reply.name) {
          const p = await store.findPlayer(keyHash);
          if (p) await store.insertScores(p.id, reply.name as string, scores).catch(() => undefined);
        }
        return reply;
      });

    case 'name': {
      const name = cleanName(body.name as string);
      if (!name) return { error: 'bad_name' };
      let posted: ScoreRow[] = [];
      const reply = await mutate(store, keyHash, async (p, save) => {
        if (await store.nameTaken(name, p.id)) return { error: 'name_taken' };
        save.playerName = name;
        posted = p.pending ?? [];
        return { patch: summary({ name, pending: null }, save), reply: (n) => view(n, { ok: true }) };
      });
      if (!reply.error && posted.length) {
        const p = await store.findPlayer(keyHash);
        if (p) await store.insertScores(p.id, name, posted).catch(() => undefined);
      }
      return reply;
    }
  }
  return { error: 'bad_request' };
}
