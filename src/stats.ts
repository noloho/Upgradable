import { reserveSpec } from './data/reserve';
// Derive the ship's effective stats from upgrades, artifacts and equipped modules.

import type { SaveData } from './save';
import { UPGRADES } from './data/upgrades';
import { ARTIFACTS } from './data/artifacts';
import { MODULE_BY_ID, MODULE_CAP, RARITY, type ModuleStat } from './data/modules';

export interface Stats {
  thrust: number; // u/s²
  fuel: number; // seconds of burn
  burnRate: number; // multiplier
  drag: number; // multiplier
  hp: number;
  armor: number; // 0..0.6 damage reduction
  shield: number;
  shieldRegen: number;
  damage: number;
  fireRate: number;
  barrels: number;
  crit: number;
  missileCount: number;
  missileDamage: number;
  missileCooldown: number;
  laserDps: number;
  magnet: number;
  /** Magnet pull strength multiplier (how fast things fly to you). */
  magnetPull: number;
  handling: number;
  creditMul: number;
  fuelPerKill: number;
  luck: number;
  launchSpeed: number;
  perfectWindow: number;
  boosterThrust: number;
  boosterTime: number;
  needleSpeed: number; // launch needle sweeps per second
  nitroFuel: number; // seconds, 0 = locked
  nitroPower: number; // fraction of thrust added while nitro burns
  reserveCharges: number;
  reservePower: number;
  /** Burn time per reserve charge, seconds. */
  reserveDur: number;
  /** Salvo mode: ram through enemies while a reserve charge burns. */
  reserveRam: boolean;
  /** Launch catapult: fraction of the personal best altitude skipped at launch. */
  launchSkip: number;
  shockCharges: number;
  shockRadius: number;
  shockBig: number; // fraction of max hp dealt to big enemies
  bounce: number; // upward speed per rammed small enemy, 0 = off
  comboWindow: number;
  comboMax: number;
  wingmanDmg: number; // fraction of blaster damage, 0 = none
  wingmanRate: number;
  stage2Fuel: number;
  stage2Thrust: number;
  ramDamage: number;
  ramSlow: number; // fraction of speed lost on collision
}

export function baseStats(): Stats {
  return {
    thrust: 120, fuel: 4, burnRate: 1, drag: 1, hp: 30, armor: 0, shield: 0, shieldRegen: 0,
    damage: 5, fireRate: 2, barrels: 1, crit: 0.02, missileCount: 0, missileDamage: 0, missileCooldown: 99,
    laserDps: 0, magnet: 40, magnetPull: 1, handling: 1, creditMul: 1, fuelPerKill: 0, luck: 1, launchSpeed: 0,
    perfectWindow: 0.03, boosterThrust: 0, boosterTime: 0, stage2Fuel: 0, stage2Thrust: 1,
    needleSpeed: 0.85, nitroFuel: 0, nitroPower: 0, reserveCharges: 0, reservePower: 0, reserveDur: 0, reserveRam: false, launchSkip: 0, shockCharges: 0, shockRadius: 0, shockBig: 0,
    bounce: 0, comboWindow: 1, comboMax: 4, wingmanDmg: 0, wingmanRate: 0,
    ramDamage: 3, ramSlow: 0.35,
  };
}

/** Summed module bonus per stat, already capped. */
export function moduleBonuses(save: SaveData): Record<ModuleStat, number> {
  const out = {
    thrust: 0, fuel: 0, hp: 0, damage: 0, fireRate: 0, credits: 0, drag: 0, magnet: 0, luck: 0, crit: 0, shield: 0, handling: 0,
  } as Record<ModuleStat, number>;
  for (const id of save.equipped) {
    const def = MODULE_BY_ID[id];
    const lvl = save.modules[id] ?? 0;
    if (!def || lvl <= 0) continue;
    const v = RARITY[def.rarity].perLevel * lvl;
    def.stats.forEach((st, i) => (out[st] += i === 0 ? v : v / 2));
  }
  for (const k of Object.keys(out) as ModuleStat[]) out[k] = Math.min(MODULE_CAP, out[k]);
  return out;
}

export function moduleSlots(save: SaveData): number {
  let n = 2;
  if (save.achievements['pulls_2']) n++;
  if (save.achievements['layer_5']) n++;
  if (save.flags['konami']) n++;
  return n;
}

export function computeStats(save: SaveData): Stats {
  const s = baseStats();
  for (const u of UPGRADES) {
    const lvl = save.upgrades[u.id] ?? 0;
    if (lvl > 0) u.apply(s, lvl);
  }
  // the catapult is a mid-game unlock
  if (!save.achievements['catapult']) s.launchSkip = 0;
  // reserve rockets: the level fills the tank, the chosen mode splits it
  const rl = save.upgrades['reserve'] ?? 0;
  if (rl > 0) {
    const r = reserveSpec(save.reserveMode, rl);
    s.reserveCharges = r.charges;
    s.reserveDur = r.dur;
    s.reservePower = r.power;
    s.reserveRam = r.ram;
  }
  // artifacts: small permanent percentages
  for (const a of ARTIFACTS) {
    if (!save.artifacts[a.id]) continue;
    const v = a.bonus.value;
    switch (a.bonus.stat) {
      case 'credits': s.creditMul *= 1 + v; break;
      case 'thrust': s.thrust *= 1 + v; break;
      case 'fuel': s.fuel *= 1 + v; break;
      case 'luck': s.luck *= 1 + v; break;
      case 'damage': s.damage *= 1 + v; break;
      case 'hp': s.hp *= 1 + v; break;
    }
  }
  // gacha modules: capped polish
  const m = moduleBonuses(save);
  s.thrust *= 1 + m.thrust;
  s.fuel *= 1 + m.fuel;
  s.hp *= 1 + m.hp;
  s.damage *= 1 + m.damage;
  s.missileDamage *= 1 + m.damage;
  s.laserDps *= 1 + m.damage;
  s.fireRate *= 1 + m.fireRate;
  s.creditMul *= 1 + m.credits;
  s.drag *= 1 - m.drag;
  s.magnet *= 1 + m.magnet;
  s.magnetPull *= 1 + m.magnet;
  s.luck *= 1 + m.luck;
  s.crit += m.crit;
  s.shield *= 1 + m.shield;
  s.handling *= 1 + m.handling;

  s.armor = Math.min(0.6, s.armor);
  s.hp = Math.round(s.hp);
  return s;
}
