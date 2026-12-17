import type { ReserveMode } from './data/reserve';
// Persistent save game in localStorage.

const KEY = 'upgradable.save.v1';

export interface LifetimeStats {
  runs: number;
  maxLayer: number;
  bestAlt: number; // world units
  bestMeters: number;
  totalClimb: number; // world units over all runs
  totalKills: number;
  kills: Record<string, number>;
  creditsEarned: number;
  creditsSpent: number;
  stardustEarned: number;
  /** Stardust paid for capsules. */
  stardustSpent: number;
  bestRunCredits: number;
  perfectLaunches: number;
  perfectStreak: number;
  bestPerfectStreak: number;
  rings: number;
  fuelPickups: number;
  scrapPickups: number;
  deaths: number;
  pulls: number;
  legendaries: number;
  upgradesBought: number;
  crusherUses: number;
  nitroTime: number;
  bestCombo: number;
  shockKills: number;
  bounces: number;
  playTime: number; // seconds in runs
  bestKillsRun: number;
  bossKills: number;
}

export interface SaveData {
  version: 1;
  credits: number;
  stardust: number;
  upgrades: Record<string, number>;
  achievements: Record<string, number>;
  artifacts: Record<string, boolean>;
  modules: Record<string, number>;
  equipped: string[];
  skins: Record<string, boolean>;
  trails: Record<string, boolean>;
  skin: string;
  trail: string;
  pity: { epic: number; legendary: number };
  stats: LifetimeStats;
  flags: Record<string, boolean>;
  /** Layers ever reached, for first-reach bonuses. */
  layersReached: Record<number, boolean>;
  settings: { sound: boolean; shake: boolean; /** At the edge, fly on in endless mode without asking. */ autoEndless: boolean };
  /** Name shown on the leaderboard ('' = not chosen yet). */
  playerName: string;
  /** Speedrun splits: start number on which each layer was first reached. */
  layerRuns: Record<number, number>;
  /** How the reserve tank is split (chosen in the workshop). */
  reserveMode: ReserveMode;
}

export function newStats(): LifetimeStats {
  return {
    runs: 0, maxLayer: 0, bestAlt: 0, bestMeters: 0, totalClimb: 0, totalKills: 0, kills: {},
    creditsEarned: 0, creditsSpent: 0, stardustEarned: 0, stardustSpent: 0, bestRunCredits: 0,
    perfectLaunches: 0, perfectStreak: 0, bestPerfectStreak: 0, rings: 0, fuelPickups: 0, scrapPickups: 0,
    deaths: 0, pulls: 0, legendaries: 0, upgradesBought: 0, crusherUses: 0, nitroTime: 0, bestCombo: 0, shockKills: 0, bounces: 0, playTime: 0,
    bestKillsRun: 0, bossKills: 0,
  };
}

export function newSave(): SaveData {
  return {
    version: 1,
    credits: 0,
    stardust: 0,
    upgrades: {},
    achievements: {},
    artifacts: {},
    modules: {},
    equipped: [],
    skins: { default: true },
    trails: { t_fire: true },
    skin: 'default',
    trail: 't_fire',
    pity: { epic: 0, legendary: 0 },
    stats: newStats(),
    flags: {},
    layersReached: { 0: true },
    settings: { sound: true, shake: true, autoEndless: false },
    playerName: '',
    reserveMode: 'twin',
    layerRuns: {},
  };
}

/** Merge with defaults so new fields appear in old saves. */
export function normalizeSave(data: Partial<SaveData>): SaveData {
  const base = newSave();
  return {
    ...base,
    ...data,
    stats: { ...base.stats, ...(data.stats ?? {}) },
    settings: { ...base.settings, ...(data.settings ?? {}) },
    pity: { ...base.pity, ...(data.pity ?? {}) },
  } as SaveData;
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return newSave();
    return normalizeSave(JSON.parse(raw) as Partial<SaveData>);
  } catch {
    return newSave();
  }
}

export function writeSave(s: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage might be unavailable (private mode) – the game still works */
  }
}

export function wipeSave(): SaveData {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  return newSave();
}

export function exportSave(s: SaveData): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(s))));
}

export function importSave(code: string): SaveData | null {
  try {
    const json = decodeURIComponent(escape(atob(code.trim())));
    const data = JSON.parse(json);
    if (data && data.version === 1) {
      localStorage.setItem(KEY, json);
      return loadSave();
    }
  } catch {
    /* invalid */
  }
  return null;
}
