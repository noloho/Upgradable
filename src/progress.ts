// All rules that change the save game: run rewards, shop, gacha, achievements.

import type { SaveData } from './save';
import type { RunResult } from './run/types';
import { ACHIEVEMENTS, type AchievementDef } from './data/achievements';
import { UPGRADE_BY_ID, upgradeCost, reqMet } from './data/upgrades';
import {
  MODULES, MODULE_BY_ID, MODULE_MAX_LEVEL, PITY_EPIC, PITY_LEGENDARY, PULL_COST, PULL10_COST, RARITY, SKINS, TRAILS,
  type Rarity,
} from './data/modules';
import { moduleSlots } from './stats';
import { weighted, pick, random } from './util';
import * as dm from './dmath';

// ───────────────────────── run ─────────────────────────

export function applyRun(save: SaveData, r: RunResult): AchievementDef[] {
  const st = save.stats;
  st.runs++;
  st.totalClimb += r.maxAlt;
  st.playTime += r.duration;
  if (r.maxAlt > st.bestAlt) st.bestAlt = r.maxAlt;
  if (r.maxMeters > st.bestMeters) st.bestMeters = r.maxMeters;
  if (r.maxLayer > st.maxLayer) st.maxLayer = r.maxLayer;
  for (const li of r.newLayers) {
    save.layersReached[li] = true;
    save.layerRuns[li] ??= st.runs;
  }
  st.totalKills += r.kills;
  for (const [k, v] of Object.entries(r.killsByType)) st.kills[k] = (st.kills[k] ?? 0) + v;
  st.bossKills += r.bossKills;
  st.bestKillsRun = Math.max(st.bestKillsRun, r.kills);
  st.creditsEarned += r.credits;
  st.bestRunCredits = Math.max(st.bestRunCredits, r.credits);
  st.stardustEarned += r.stardust;
  st.rings += r.rings;
  st.fuelPickups += r.fuelPickups;
  st.scrapPickups += r.scrapPickups;
  st.nitroTime += r.nitroTime;
  st.bestCombo = Math.max(st.bestCombo, r.bestCombo);
  st.shockKills += r.shockKills;
  st.bounces += r.bounces;
  if (r.died) st.deaths++;
  if (r.perfectLaunch) {
    st.perfectLaunches++;
    st.perfectStreak++;
    st.bestPerfectStreak = Math.max(st.bestPerfectStreak, st.perfectStreak);
  } else st.perfectStreak = 0;

  save.credits += r.credits;
  save.stardust += r.stardust;
  for (const a of r.artifacts) save.artifacts[a] = true;
  if (r.ghost) {
    save.flags['ghost'] = true;
    save.skins['ghost'] = true;
  }
  if (r.maxLayer >= 8) save.skins['void'] = true;
  return checkAchievements(save, r);
}

/** Bring older saves up to date with renamed/removed content. */
export function migrateSave(save: SaveData): void {
  const ab = save.upgrades['afterburner'];
  if (ab !== undefined) {
    // the afterburner became Nitro (own tank)
    save.upgrades['nitro'] = Math.max(save.upgrades['nitro'] ?? 0, Math.min(10, ab));
    delete save.upgrades['afterburner'];
  }
}

// ───────────────────────── achievements ─────────────────────────

export function checkAchievements(save: SaveData, run?: RunResult): AchievementDef[] {
  const out: AchievementDef[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const a of ACHIEVEMENTS) {
      if (save.achievements[a.id]) continue;
      if (!a.check(save, run)) continue;
      save.achievements[a.id] = Date.now();
      save.credits += a.reward.credits ?? 0;
      save.stardust += a.reward.stardust ?? 0;
      save.stats.creditsEarned += a.reward.credits ?? 0;
      save.stats.stardustEarned += a.reward.stardust ?? 0;
      out.push(a);
      changed = true;
    }
  }
  return out;
}

// ───────────────────────── shop ─────────────────────────

export function buyUpgrade(save: SaveData, id: string): boolean {
  const u = UPGRADE_BY_ID[id];
  if (!u) return false;
  const lvl = save.upgrades[id] ?? 0;
  if (lvl >= u.max || !reqMet(u.req, save)) return false;
  const cost = upgradeCost(u, lvl);
  if (save.credits < cost) return false;
  save.credits -= cost;
  save.upgrades[id] = lvl + 1;
  save.stats.upgradesBought++;
  save.stats.creditsSpent += cost;
  return true;
}

/** Schrottpresse: turns credits into stardust at a steadily worsening rate – the grind valve. */
export const CRUSH_DUST = 5;
export function crushCost(save: SaveData): number {
  return Math.ceil(400 * dm.pow(1.22, save.stats.crusherUses));
}
export function crush(save: SaveData): boolean {
  const c = crushCost(save);
  if (save.credits < c) return false;
  save.credits -= c;
  save.stardust += CRUSH_DUST;
  save.stats.crusherUses++;
  save.stats.creditsSpent += c;
  save.stats.stardustEarned += CRUSH_DUST;
  return true;
}

// ───────────────────────── gacha ─────────────────────────

export interface PullResult {
  kind: 'module' | 'skin' | 'trail';
  id: string;
  name: string;
  rarity: Rarity;
  isNew: boolean;
  level?: number;
  refund?: number;
}

function rollRarity(save: SaveData): Rarity {
  save.pity.epic++;
  save.pity.legendary++;
  let r: Rarity;
  if (save.pity.legendary >= PITY_LEGENDARY) r = 'legendary';
  else if (save.pity.epic >= PITY_EPIC) r = weighted(['epic', 'legendary'] as Rarity[], (x) => RARITY[x].weight);
  else r = weighted(['common', 'rare', 'epic', 'legendary'] as Rarity[], (x) => RARITY[x].weight);
  if (r === 'legendary') {
    save.pity.legendary = 0;
    save.pity.epic = 0;
  } else if (r === 'epic') save.pity.epic = 0;
  return r;
}

function pullOne(save: SaveData): PullResult {
  const rarity = rollRarity(save);
  save.stats.pulls++;
  if (rarity === 'legendary') save.stats.legendaries++;

  // 15% cosmetic, if one of that rarity exists
  if (random() < 0.15) {
    const skins = SKINS.filter((s) => !s.special && s.rarity === rarity);
    const trails = TRAILS.filter((t) => !t.special && t.rarity === rarity);
    const pool: Array<{ kind: 'skin' | 'trail'; id: string; name: string }> = [
      ...skins.map((s) => ({ kind: 'skin' as const, id: s.id, name: s.name })),
      ...trails.map((t) => ({ kind: 'trail' as const, id: t.id, name: t.name })),
    ];
    if (pool.length) {
      const c = pick(pool);
      const owned = c.kind === 'skin' ? save.skins : save.trails;
      const isNew = !owned[c.id];
      owned[c.id] = true;
      const refund = isNew ? 0 : RARITY[rarity].dupDust;
      save.stardust += refund;
      save.stats.stardustEarned += refund;
      return { kind: c.kind, id: c.id, name: c.name, rarity, isNew, refund };
    }
  }

  const m = pick(MODULES.filter((x) => x.rarity === rarity));
  const lvl = save.modules[m.id] ?? 0;
  if (lvl >= MODULE_MAX_LEVEL) {
    const refund = RARITY[rarity].dupDust;
    save.stardust += refund;
    save.stats.stardustEarned += refund;
    return { kind: 'module', id: m.id, name: m.name, rarity, isNew: false, level: lvl, refund };
  }
  save.modules[m.id] = lvl + 1;
  // auto-equip into a free slot
  if (lvl === 0 && save.equipped.length < moduleSlots(save)) save.equipped.push(m.id);
  return { kind: 'module', id: m.id, name: m.name, rarity, isNew: lvl === 0, level: lvl + 1 };
}

export function pull(save: SaveData, n: 1 | 10): PullResult[] | null {
  const cost = n === 10 ? PULL10_COST : PULL_COST;
  if (save.stardust < cost) return null;
  save.stardust -= cost;
  save.stats.stardustSpent += cost;
  const out: PullResult[] = [];
  for (let i = 0; i < n; i++) out.push(pullOne(save));
  return out;
}

export function toggleEquip(save: SaveData, id: string): boolean {
  const i = save.equipped.indexOf(id);
  if (i >= 0) {
    save.equipped.splice(i, 1);
    return true;
  }
  if (!MODULE_BY_ID[id] || !(save.modules[id] > 0)) return false;
  if (save.equipped.length >= moduleSlots(save)) return false;
  save.equipped.push(id);
  return true;
}
