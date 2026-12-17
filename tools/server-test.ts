// End-to-end test of the game server logic with an in-memory store: npm run test:server
// A bot plays real flights in "browser mode" (recorder), the server replays them and must agree.

import { handle, type PlayerRow, type ScoreRow, type Store } from '../server/core';
import { normalizeSave, type SaveData } from '../src/save';
import { computeStats } from '../src/stats';
import { Run } from '../src/run/run';
import { Recorder, applyEvents, STEP, EV_ENDLESS } from '../src/run/replay';
import { seededRandom } from '../src/dmath';
import { UPGRADES } from '../src/data/upgrades';
import { EDGE_Y } from '../src/run/run';

export function memoryStore() {
  const players = new Map<string, PlayerRow & { keyHash: string; ip: string | null; created: number; completion?: number; edge_runs?: number | null }>();
  const scores: Array<ScoreRow & { name: string; playerId: string }> = [];
  let n = 0;
  const store: Store = {
    async findPlayer(h) {
      const p = [...players.values()].find((x) => x.keyHash === h);
      return p ? structuredClone(p) : null;
    },
    async createPlayer(h, save, ip) {
      const p = { id: `p${++n}`, keyHash: h, save, rev: 0, name: null, ticket: null, pending: null, ip, created: Date.now() };
      players.set(p.id, p);
      return structuredClone(p);
    },
    async playersFromIp(ip, since) {
      return [...players.values()].filter((p) => p.ip === ip && p.created > since).length;
    },
    async updatePlayer(p, patch) {
      const cur = players.get(p.id)!;
      if (cur.rev !== p.rev) return false;
      Object.assign(cur, structuredClone(patch), { rev: p.rev + 1 });
      return true;
    },
    async nameTaken(name, except) {
      return [...players.values()].some((p) => p.id !== except && p.name?.toLowerCase() === name.toLowerCase());
    },
    async insertScores(playerId, name, rows) {
      for (const r of rows) scores.push({ ...r, name, playerId });
    },
  };
  return { store, players, scores };
}

/** A bot flight in "browser mode": returns the recording and what the browser computed. */
function fly(save: SaveData, seed: string, edgeChoice: 'ask' | 'endless', botSeed: string) {
  const rnd = seededRandom(botSeed);
  const run = new Run(structuredClone(save), computeStats(save), edgeChoice, seed);
  const rec = new Recorder();
  const keys = new Set<string>();
  const src = { left: false, right: false, boost: false, cut: false, pointerDown: false, clicked: false, wasPressed: (...c: string[]) => c.some((k) => keys.has(k)) };
  let steps = 0;
  while (run.phase !== 'done' && steps < 120 * 600) {
    keys.clear();
    if (run.phase === 'countdown') {
      if (Math.abs(run.charge - 0.8) < 0.02) keys.add('Space');
    } else {
      if (rnd() < 0.02) {
        src.left = rnd() < 0.4;
        src.right = !src.left && rnd() < 0.5;
      }
      src.boost = run.ship.nitro > 0 && run.ship.fuel <= 0;
      if (run.ship.vy < 0 && rnd() < 0.05) keys.add('KeyW');
      if (rnd() < 0.004) keys.add('KeyE');
    }
    if (run.edgePrompt) rec.event(EV_ENDLESS);
    const { input, events } = rec.next(src, 0);
    if (applyEvents(run, events)) run.update(STEP, input);
    steps++;
  }
  return { rec: rec.steps, result: run.result(), steps };
}

let failed = 0;
function check(label: string, cond: boolean, info: unknown = '') {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`, cond ? '' : info);
  if (!cond) failed++;
}

export async function main() {
  const { store, players, scores } = memoryStore();
  let now = Date.now();
  const ctx = () => ({ ip: '1.2.3.4', now });

  const created = await handle({ op: 'new' }, ctx(), store);
  const key = created.key as string;
  check('new player has a key and a ticket', !!key && !!(created.ticket as { seed: string })?.seed);
  check('key is not stored, only its hash', ![...players.values()].some((p) => JSON.stringify(p).includes(key)));

  check('buying without credits is refused', (await handle({ op: 'act', key, action: { type: 'buy', id: 'engine' } }, ctx(), store)).ok === false);
  check('unknown key is refused', (await handle({ op: 'load', key: 'x'.repeat(24) }, ctx(), store)).error === 'unknown_player');

  // a real flight
  let ticket = created.ticket as { id: string; seed: string };
  let save = normalizeSave(created.save as SaveData);
  const f1 = fly(save, ticket.seed, 'ask', 'bot1');
  check('finishing too early is refused', (await handle({ op: 'finish', key, ticket: ticket.id, rec: f1.rec, edgeChoice: 'ask' }, ctx(), store)).error === 'too_fast');
  now += (f1.steps * STEP + 1) * 1000;
  const r1 = await handle({ op: 'finish', key, ticket: ticket.id, rec: f1.rec, edgeChoice: 'ask' }, ctx(), store);
  const res1 = r1.result as { maxMeters: number; credits: number };
  check('server replay matches the browser', !r1.error && res1.maxMeters === f1.result.maxMeters && res1.credits === f1.result.credits, r1);
  save = normalizeSave(r1.save as SaveData);
  check('server booked the credits (plus achievement rewards)', save.credits >= f1.result.credits && save.stats.runs === 1, save.credits);
  check('ticket is single use', (await handle({ op: 'finish', key, ticket: ticket.id, rec: f1.rec }, ctx(), store)).error === 'bad_ticket');
  check('no name yet: scores wait', scores.length === 0 && (players.get('p1')!.pending?.length ?? 0) > 0);

  // a forged flight: claim the recording of another seed
  ticket = r1.ticket as { id: string; seed: string };
  const forged = fly(save, 'some-other-seed', 'ask', 'bot2');
  now += 600_000;
  const r2 = await handle({ op: 'finish', key, ticket: ticket.id, rec: forged.rec, edgeChoice: 'ask' }, ctx(), store);
  const res2 = r2.result as { maxMeters: number } | undefined;
  check('a recording for another seed gives the server\'s own result, not the claimed one', !!r2.error || res2!.maxMeters !== forged.result.maxMeters || forged.result.maxMeters === f1.result.maxMeters, { r2: r2.error, a: res2?.maxMeters, b: forged.result.maxMeters });
  check('garbage recording is refused', (await handle({ op: 'finish', key, ticket: (r2.ticket as { id: string })?.id ?? 'x', rec: [1, 99999999, 0] }, ctx(), store)).error !== undefined);
  // the garbage call keeps the ticket: get a fresh one either way
  ticket = (await handle({ op: 'ticket', key }, ctx(), store)).ticket as { id: string; seed: string };
  save = normalizeSave(((await handle({ op: 'load', key }, ctx(), store)).save) as SaveData);
  ticket = players.get('p1')!.ticket as { id: string; seed: string };

  // name: pending scores go online
  const nm = await handle({ op: 'name', key, name: 'Testpilot' }, ctx(), store);
  check('name set, pending scores posted', nm.ok === true && scores.length > 0 && scores.every((s) => s.name === 'Testpilot'), scores);
  const other = await handle({ op: 'new' }, ctx(), store);
  check('name already taken', (await handle({ op: 'name', key: other.key, name: 'testpilot' }, ctx(), store)).error === 'name_taken');

  // shop through the server
  const buy = await handle({ op: 'act', key, action: { type: 'buy', id: 'engine' } }, ctx(), store);
  check('buying with credits works', buy.ok === true && (buy.save as SaveData).upgrades['engine'] === 1, buy);
  const cheat = await handle({ op: 'act', key, action: { type: 'buy', id: 'does-not-exist' } }, ctx(), store);
  check('unknown upgrade refused', cheat.ok === false);

  // a strong player reaching the edge and going endless: completion + edge board
  const p = players.get('p1')!;
  for (const u of UPGRADES) p.save.upgrades[u.id] = u.max;
  p.save.stats.bestAlt = EDGE_Y;
  p.save.stats.runs = 41;
  let best = 0;
  for (let i = 0; i < 8 && !p.edge_runs; i++) {
    const t = players.get('p1')!.ticket!;
    const f = fly(players.get('p1')!.save, t.seed, 'endless', 'edge' + i);
    now += (f.steps * STEP + 1) * 1000;
    const r = await handle({ op: 'finish', key, ticket: t.id, rec: f.rec, edgeChoice: 'endless' }, ctx(), store);
    check(`strong flight ${i} replays identically`, !r.error && (r.result as { maxMeters: number }).maxMeters === f.result.maxMeters, r.error);
    best = Math.max(best, f.result.endlessMeters);
  }
  const pp = players.get('p1')!;
  console.log('edge_runs', pp.edge_runs, 'completion', pp.completion, 'best endless m', Math.round(best), 'scores', scores.length);
  check('completion is computed', (pp.completion ?? 0) > 0);

  const wipe = await handle({ op: 'act', key, action: { type: 'wipe' } }, ctx(), store);
  check('wipe resets the save but keeps the name', (wipe.save as SaveData).stats.runs === 0 && wipe.name === 'Testpilot');

  console.log(failed ? `${failed} FAILED` : 'all passed');
  return failed;
}
