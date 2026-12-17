// Every change a player can make to the save in the hangar, as one function. The browser runs it for an
// instant response, the server runs the very same code and its answer is what counts.

import type { SaveData } from './save';
import type { AchievementDef } from './data/achievements';
import { ACHIEVEMENTS } from './data/achievements';
import { UPGRADES } from './data/upgrades';
import { ARTIFACTS } from './data/artifacts';
import { LAYERS } from './data/layers';
import { MODULES, MODULE_MAX_LEVEL, SKINS, TRAILS } from './data/modules';
import { buyUpgrade, checkAchievements, crush, pull, toggleEquip, type PullResult } from './progress';

export type Action =
  | { type: 'buy'; id: string }
  | { type: 'crush' }
  | { type: 'pull'; n: 1 | 10 }
  | { type: 'equip'; id: string }
  | { type: 'rmode'; mode: string }
  | { type: 'skin'; id: string }
  | { type: 'trail'; id: string }
  | { type: 'moon' }
  | { type: 'konami' }
  | { type: 'wipe' };

export interface ActionResult {
  ok: boolean;
  pulls?: PullResult[];
  achievements: AchievementDef[];
}

/** Apply `a` to `save` (in place). Anything not allowed leaves the save unchanged and returns ok: false. */
export function applyAction(save: SaveData, a: Action): ActionResult {
  let ok = false;
  let pulls: PullResult[] | undefined;
  switch (a?.type) {
    case 'buy':
      ok = typeof a.id === 'string' && buyUpgrade(save, a.id);
      break;
    case 'crush':
      ok = crush(save);
      break;
    case 'pull': {
      const res = pull(save, a.n === 10 ? 10 : 1);
      ok = !!res;
      pulls = res ?? undefined;
      break;
    }
    case 'equip':
      ok = typeof a.id === 'string' && toggleEquip(save, a.id);
      break;
    case 'rmode':
      if (a.mode === 'salvo' || a.mode === 'twin' || a.mode === 'long') {
        save.reserveMode = a.mode;
        ok = true;
      }
      break;
    case 'skin':
      if (save.skins[a.id]) {
        save.skin = a.id;
        ok = true;
      }
      break;
    case 'trail':
      if (save.trails[a.id]) {
        save.trail = a.id;
        ok = true;
      }
      break;
    case 'moon':
      // seven clicks on the moon in the hangar – a secret anyone can find, nothing to protect
      ok = !save.flags['moonclick'];
      save.flags['moonclick'] = true;
      break;
    case 'konami':
      ok = !save.flags['konami'];
      save.flags['konami'] = true;
      save.skins['retro'] = true;
      break;
  }
  const achievements = ok ? checkAchievements(save) : [];
  return { ok, pulls, achievements };
}

export const NAME_MAX = 16;
export function cleanName(raw: string): string {
  return String(raw ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

// ───────────────────────── completion ─────────────────────────

/** How much of the game is collected, 0..100: upgrades, achievements, artifacts, modules, paint jobs, layers. */
export function completion(save: SaveData): number {
  const frac = (have: number, all: number) => (all > 0 ? Math.min(1, have / all) : 1);
  const upMax = UPGRADES.reduce((n, u) => n + u.max, 0);
  const upHave = UPGRADES.reduce((n, u) => n + Math.min(u.max, save.upgrades[u.id] ?? 0), 0);
  const parts = [
    frac(upHave, upMax),
    frac(ACHIEVEMENTS.filter((a) => save.achievements[a.id]).length, ACHIEVEMENTS.length),
    frac(ARTIFACTS.filter((a) => save.artifacts[a.id]).length, ARTIFACTS.length),
    frac(MODULES.reduce((n, m) => n + Math.min(MODULE_MAX_LEVEL, save.modules[m.id] ?? 0), 0), MODULES.length * MODULE_MAX_LEVEL),
    frac(SKINS.filter((s) => save.skins[s.id]).length + TRAILS.filter((t) => save.trails[t.id]).length, SKINS.length + TRAILS.length),
    frac(LAYERS.filter((_, i) => save.layersReached[i]).length, LAYERS.length),
  ];
  return Math.floor((parts.reduce((a, b) => a + b, 0) / parts.length) * 1000) / 10;
}

/** Start number on which the edge of the map was first reached, or null. */
export function edgeRuns(save: SaveData): number | null {
  return save.layerRuns[LAYERS.length - 1] ?? null;
}
