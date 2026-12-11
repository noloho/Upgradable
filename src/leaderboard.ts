// Leaderboard: best flight per player name, kept in this browser (localStorage).
// Two boards: "height" (highest altitude, capped at the edge, ties go to fewer starts)
// and "endless" (distance flown past the edge in endless mode).

import type { RunResult } from './run/types';
import { EDGE_Y } from './run/run';
import { unitsToMeters } from './data/layers';

export type BoardId = 'height' | 'endless';

export interface BoardEntry {
  name: string;
  /** Displayed meters (height or endless distance). */
  score: number;
  /** Start number of that flight (tie-break: fewer is better). */
  run: number;
  /** Endless sector reached (endless board only). */
  sector?: number;
  date: number;
}

export type Boards = Record<BoardId, BoardEntry[]>;

const KEY = 'upgradable.leaderboard.v1';
export const BOARD_SIZE = 20;
export const NAME_MAX = 16;
export const EDGE_METERS = unitsToMeters(EDGE_Y);

export function cleanName(raw: string): string {
  return raw.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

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
