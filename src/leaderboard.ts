// Leaderboards.
// Flight boards: "height" (highest altitude, capped at the edge, ties go to fewer starts) and "endless"
// (distance flown past the edge). Kept in this browser, and online where the game server writes them.
// Player boards (online only, computed by the server from the save): "edge" (fewest starts to reach the
// edge of the map) and "completion" (how much of the game is collected, in %).

import type { RunResult } from './run/types';
import { EDGE_Y } from './run/run';
import { unitsToMeters } from './data/layers';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

export type BoardId = 'height' | 'endless';
export type OnlineBoardId = BoardId | 'edge' | 'completion';

export interface BoardEntry {
  name: string;
  /** Displayed meters (height or endless distance). */
  score: number;
  /** Start number of that flight (tie-break: fewer is better). */
  run: number;
  /** Endless sector reached (endless board only). */
  sector?: number;
  /** Online: an entry from before the game server (not checked, belongs to no save). */
  legacy?: boolean;
  date: number;
}

export type Boards = Record<BoardId, BoardEntry[]>;
export type OnlineBoards = Record<OnlineBoardId, BoardEntry[]>;

const KEY = 'upgradable.leaderboard.v1';
export const BOARD_SIZE = 20;
export const EDGE_METERS = unitsToMeters(EDGE_Y);
export { cleanName, NAME_MAX } from './rules';

export function loadBoards(): Boards {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Boards>;
    return { height: data.height ?? [], endless: data.endless ?? [] };
  } catch {
    return { height: [], endless: [] };
  }
}

function writeBoards(b: Boards) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* storage unavailable */
  }
}

const better = (a: BoardEntry, b: BoardEntry) => (a.score !== b.score ? b.score - a.score : a.run - b.run);

/** The board entries a finished flight would produce (without a name yet). */
export function entriesFor(r: RunResult, runNo: number): Array<[BoardId, Omit<BoardEntry, 'name'>]> {
  const out: Array<[BoardId, Omit<BoardEntry, 'name'>]> = [];
  const date = Date.now();
  if (r.maxMeters >= 1) out.push(['height', { score: Math.min(r.maxMeters, EDGE_METERS), run: runNo, date }]);
  if (r.endless && r.endlessMeters >= 1) out.push(['endless', { score: r.endlessMeters, run: runNo, date, sector: r.sector }]);
  return out;
}

/**
 * Put a flight on the boards under `name`. Keeps only each name's best entry per board.
 * Returns the rank (1-based) per board, or nothing for boards it did not make.
 */
export function submit(name: string, entries: Array<[BoardId, Omit<BoardEntry, 'name'>]>): Partial<Record<BoardId, number>> {
  const boards = loadBoards();
  const ranks: Partial<Record<BoardId, number>> = {};
  for (const [id, e] of entries) {
    const entry: BoardEntry = { ...e, name };
    let list = boards[id];
    const own = list.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (own && better(own, entry) <= 0) continue; // already have a better (or equal) one
    list = list.filter((x) => x !== own);
    list.push(entry);
    list.sort(better);
    list = list.slice(0, BOARD_SIZE);
    boards[id] = list;
    const i = list.indexOf(entry);
    if (i >= 0) ranks[id] = i + 1;
  }
  writeBoards(boards);
  return ranks;
}

// ───────────────────────── online (Supabase) ─────────────────────────

export const onlineEnabled = !!(SUPABASE_URL && SUPABASE_KEY);

function headers(): Record<string, string> {
  const h: Record<string, string> = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  // legacy anon keys are JWTs and also go in Authorization; new publishable keys only in apikey
  if (SUPABASE_KEY.startsWith('eyJ')) h.Authorization = `Bearer ${SUPABASE_KEY}`;
  return h;
}

const api = (path: string) => `${SUPABASE_URL.replace(/\/+$/, '').replace(/\/rest\/v1$/, '')}/rest/v1/${path}`;

async function get<T>(q: string): Promise<T> {
  const res = await fetch(api(q), { headers: headers() });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** One online board, best first. Scores are written only by the game server. */
export async function fetchOnline(id: OnlineBoardId): Promise<BoardEntry[]> {
  if (id === 'height' || id === 'endless') {
    const rows = await get<Array<{ name: string; score: number; run: number; sector: number | null; created_at: string; legacy: boolean }>>(
      `leaderboard?select=name,score,run,sector,created_at,legacy&board=eq.${id}&order=score.desc,run.asc&limit=${BOARD_SIZE}`,
    );
    return rows.map((r) => ({ name: r.name, score: r.score, run: r.run, sector: r.sector ?? undefined, date: Date.parse(r.created_at), legacy: r.legacy }));
  }
  const rows = await get<Array<{ name: string; edge_runs: number | null; completion: number; updated_at: string }>>(
    id === 'edge'
      ? `player_boards?select=name,edge_runs,completion,updated_at&edge_runs=not.is.null&order=edge_runs.asc,updated_at.asc&limit=${BOARD_SIZE}`
      : `player_boards?select=name,edge_runs,completion,updated_at&completion=gt.0&order=completion.desc,updated_at.asc&limit=${BOARD_SIZE}`,
  );
  return rows.map((r) => ({
    name: r.name,
    score: id === 'edge' ? (r.edge_runs ?? 0) : r.completion,
    run: r.edge_runs ?? 0,
    date: Date.parse(r.updated_at),
  }));
}
