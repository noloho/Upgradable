import type { Stats } from '../stats';
import type { SaveData } from '../save';
import { LAYERS } from './layers';
import { ARTIFACTS } from './artifacts';
import { reserveText } from './reserve';
import * as dm from '../dmath';

export type UpgradeCategory = 'drive' | 'hull' | 'weapons' | 'tech';

export const CATEGORY_NAMES: Record<UpgradeCategory, string> = {
  drive: 'Antrieb',
  hull: 'Hülle',
  weapons: 'Waffen',
  tech: 'Technik',
};

export interface Requirement {
  /** Layer index that must have been reached at least once. */
  layer?: number;
  /** Other upgrade at a minimum level. */
  upgrade?: [string, number];
  /** An achievement id that must be unlocked. */
  achievement?: string;
  /** Custom check (used for secrets). */
  custom?: (s: SaveData) => boolean;
  customText?: string;
}

export interface UpgradeDef {
  id: string;
  name: string;
  /** Pixel icon key (see gfx/icons.ts). */
  icon: string;
  category: UpgradeCategory;
  desc: string;
  /** Optional key hint for active abilities. */
  key?: string;
  max: number;
  baseCost: number;
  growth: number;
  apply: (s: Stats, lvl: number) => void;
  /** Human readable value at a level, used for “now → next”. */
  show: (lvl: number, save?: SaveData) => string;
  req?: Requirement;
  /** Hidden in the shop until unlocked. */
  secret?: boolean;
}

export const UPGRADES: UpgradeDef[] = [
  // ───────────── Antrieb ─────────────
  {
    id: 'engine', name: 'Haupttriebwerk', icon: 'flame', category: 'drive', max: 20, baseCost: 50, growth: 1.4,
    desc: 'Mehr Schub. Die wichtigste Zahl im Spiel.',
    apply: (s, l) => (s.thrust += 6 * l + 0.15 * l * l),
    show: (l) => `+${(6 * l + 0.15 * l * l).toFixed(0)} Schub`,
  },
  {
    id: 'tank', name: 'Treibstofftank', icon: 'fuel', category: 'drive', max: 20, baseCost: 40, growth: 1.4,
    desc: 'Längere Brenndauer.',
    apply: (s, l) => (s.fuel += 0.6 * l),
    show: (l) => `${(4 + 0.6 * l).toFixed(1)} s Brenndauer`,
  },
  {
    id: 'injector', name: 'Einspritzung', icon: 'injector', category: 'drive', max: 10, baseCost: 300, growth: 1.7,
    desc: 'Verbrennt Treibstoff effizienter.',
    apply: (s, l) => (s.burnRate *= dm.pow(0.94, l)),
    show: (l) => `-${((1 - dm.pow(0.94, l)) * 100).toFixed(0)}% Verbrauch`,
    req: { layer: 1 },
  },
  {
    id: 'booster', name: 'Feststoff-Booster', icon: 'booster', category: 'drive', max: 12, baseCost: 300, growth: 1.55,
    desc: 'Zwei Booster zünden beim Start und werden danach abgeworfen.',
    apply: (s, l) => {
      s.boosterThrust = 50 + 12 * l;
      s.boosterTime = 1.2 + 0.25 * l;
    },
    show: (l) => (l === 0 ? 'keine' : `+${50 + 12 * l} Schub, ${(1.2 + 0.25 * l).toFixed(1)} s`),
    req: { upgrade: ['engine', 3] },
  },
  {
    id: 'nitro', name: 'Nitro', icon: 'nitro', category: 'drive', key: 'LEERTASTE', max: 10, baseCost: 500, growth: 1.7,
    desc: 'Eigener Nitro-Tank. LEERTASTE halten = Extraschub, auch wenn der Haupttank leer ist.',
    apply: (s, l) => {
      s.nitroFuel = 1.5;
      s.nitroPower = 0.9 + 0.1 * l;
    },
    show: (l) => (l === 0 ? 'gesperrt' : `+${((0.9 + 0.1 * l) * 100).toFixed(0)}% Schub`),
    req: { layer: 1 },
  },
  {
    id: 'nitrotank', name: 'Nitro-Flaschen', icon: 'nitrotank', category: 'drive', max: 10, baseCost: 600, growth: 1.6,
    desc: 'Mehr Nitro pro Flug. Blaue Kanister füllen Nitro unterwegs auf.',
    apply: (s, l) => (s.nitroFuel += 0.35 * l),
    show: (l) => `${(1.5 + 0.35 * l).toFixed(1)} s Nitro`,
    req: { upgrade: ['nitro', 1] },
  },
  {
    id: 'reserve', name: 'Reserveraketen', icon: 'reserve', category: 'drive', key: 'W', max: 8, baseCost: 1500, growth: 1.9,
    desc: 'Eigener Reservetank. W zündet – am besten, wenn der Antrieb ausgeht. Wie der Tank aufgeteilt wird, wählst du unten.',
    // values depend on the chosen mode, see computeStats + data/reserve.ts
    apply: () => {},
    show: (l, save) => reserveText(save?.reserveMode ?? 'twin', l),
    req: { layer: 2 },
  },
  {
    id: 'stage2', name: 'Zweite Stufe', icon: 'stage', category: 'drive', max: 8, baseCost: 6000, growth: 1.85,
    desc: 'Ist der Tank leer, zündet eine zweite Stufe mit eigenem Treibstoff.',
    apply: (s, l) => {
      s.stage2Fuel = 1.5 + 0.5 * l;
      s.stage2Thrust = 1.1 + 0.04 * l;
    },
    show: (l) => (l === 0 ? 'keine' : `${(1.5 + 0.5 * l).toFixed(1)} s mit x${(1.1 + 0.04 * l).toFixed(2)} Schub`),
    req: { layer: 3 },
  },
  {
    id: 'quantum', name: 'Quantenantrieb', icon: 'quantum', category: 'drive', max: 5, baseCost: 250_000, growth: 2.2,
    desc: 'Ein Antrieb aus einer anderen Zeit. Mehr Schub, weniger Widerstand.',
    apply: (s, l) => {
      s.thrust *= 1 + 0.06 * l;
      s.drag *= 1 - 0.05 * l;
    },
    show: (l) => `x${(1 + 0.06 * l).toFixed(2)} Schub`,
    req: { custom: (sv) => ARTIFACTS.every((a) => sv.artifacts[a.id]), customText: 'Alle Artefakte gefunden' },
    secret: true,
  },

  // ───────────── Hülle ─────────────
  {
    id: 'hull', name: 'Panzerung', icon: 'armor', category: 'hull', max: 20, baseCost: 40, growth: 1.42,
    desc: 'Mehr Hüllenpunkte.',
    apply: (s, l) => (s.hp += 12 * l + l * l),
    show: (l) => `${30 + 12 * l + l * l} HP`,
  },
  {
    id: 'aero', name: 'Aerodynamik', icon: 'wing', category: 'hull', max: 12, baseCost: 90, growth: 1.6,
    desc: 'Weniger Luftwiderstand = höhere Endgeschwindigkeit.',
    apply: (s, l) => (s.drag *= dm.pow(0.91, l)),
    show: (l) => `-${((1 - dm.pow(0.91, l)) * 100).toFixed(0)}% Widerstand`,
  },
  {
    id: 'plating', name: 'Reaktivplatten', icon: 'plates', category: 'hull', max: 10, baseCost: 400, growth: 1.65,
    desc: 'Reduziert erlittenen Schaden.',
    apply: (s, l) => (s.armor += 0.04 * l),
    show: (l) => `-${4 * l}% Schaden`,
    req: { layer: 1 },
  },
  {
    id: 'shield', name: 'Schildgenerator', icon: 'shield', category: 'hull', max: 10, baseCost: 1200, growth: 1.7,
    desc: 'Ein Energieschild schluckt Treffer und lädt sich wieder auf.',
    apply: (s, l) => {
      s.shield = 10 + 8 * l;
      s.shieldRegen = 2 + 0.7 * l;
    },
    show: (l) => (l === 0 ? 'kein Schild' : `${10 + 8 * l} Schild, +${(2 + 0.7 * l).toFixed(1)}/s`),
    req: { layer: 2 },
  },
  {
    id: 'ram', name: 'Rammsporn', icon: 'spike', category: 'hull', max: 10, baseCost: 150, growth: 1.6,
    desc: 'Rammen macht Schaden und bremst dich weniger.',
    apply: (s, l) => {
      s.ramDamage += 6 * l;
      s.ramSlow *= dm.pow(0.93, l);
    },
    show: (l) => `${3 + 6 * l} Rammschaden`,
  },
  {
    id: 'bounce', name: 'Prallpanzer', icon: 'spring', category: 'hull', max: 8, baseCost: 350, growth: 1.7,
    desc: 'Kleine Gegner, die du rammst, katapultieren dich nach oben statt dich zu bremsen.',
    apply: (s, l) => (s.bounce = 14 + 6 * l),
    show: (l) => (l === 0 ? 'aus' : `+${14 + 6 * l} Tempo pro Abpraller`),
    req: { layer: 1, upgrade: ['ram', 2] },
  },

  // ───────────── Waffen ─────────────
  {
    id: 'blaster', name: 'Blaster-Kaliber', icon: 'bullet', category: 'weapons', max: 25, baseCost: 40, growth: 1.4,
    desc: 'Schaden pro Schuss. Feuert automatisch mit Zielhilfe.',
    apply: (s, l) => (s.damage *= 1 + 0.28 * l),
    show: (l) => `${(5 * (1 + 0.28 * l)).toFixed(1)} Schaden`,
  },
  {
    id: 'firerate', name: 'Feuerrate', icon: 'bolt', category: 'weapons', max: 15, baseCost: 60, growth: 1.52,
    desc: 'Schüsse pro Sekunde.',
    apply: (s, l) => (s.fireRate += 0.3 * l),
    show: (l) => `${(2 + 0.3 * l).toFixed(1)} /s`,
  },
  {
    id: 'barrels', name: 'Zusatzläufe', icon: 'barrels', category: 'weapons', max: 4, baseCost: 500, growth: 4,
    desc: 'Mehr Projektile pro Salve (Fächer).',
    apply: (s, l) => (s.barrels += l),
    show: (l) => `${1 + l} Läufe`,
    req: { upgrade: ['firerate', 3] },
  },
  {
    id: 'crit', name: 'Zielcomputer', icon: 'crosshair', category: 'weapons', max: 10, baseCost: 900, growth: 1.6,
    desc: 'Chance auf kritische Treffer (x2.5).',
    apply: (s, l) => (s.crit += 0.03 * l),
    show: (l) => `${2 + 3 * l}% Krit`,
    req: { layer: 2 },
  },
  {
    id: 'shockwave', name: 'Schockwelle', icon: 'shock', category: 'weapons', key: 'E', max: 10, baseCost: 900, growth: 1.65,
    desc: 'E löst eine Druckwelle aus: kleine Gegner im Umkreis platzen, große nehmen schweren Schaden.',
    apply: (s, l) => {
      s.shockCharges = 1 + Math.floor(l / 4);
      s.shockRadius = 110 + 12 * l;
      s.shockBig = 0.25 + 0.03 * l;
    },
    show: (l) => (l === 0 ? 'gesperrt' : `${1 + Math.floor(l / 4)}× pro Flug, Radius ${110 + 12 * l}`),
    req: { layer: 2 },
  },
  {
    id: 'missiles', name: 'Lenkraketen', icon: 'missile', category: 'weapons', max: 12, baseCost: 1800, growth: 1.6,
    desc: 'Zielsuchende Raketen, die automatisch das stärkste Ziel jagen.',
    apply: (s, l) => {
      s.missileCount = 1 + Math.floor(l / 4);
      s.missileDamage = 25 * (1 + 0.3 * l);
      s.missileCooldown = 2.6 * dm.pow(0.93, l);
    },
    show: (l) => (l === 0 ? 'keine' : `${1 + Math.floor(l / 4)}× ${(25 * (1 + 0.3 * l)).toFixed(0)} / ${(2.6 * dm.pow(0.93, l)).toFixed(1)} s`),
    req: { layer: 2 },
  },
  {
    id: 'wingman', name: 'Begleitdrohne', icon: 'drone', category: 'weapons', max: 10, baseCost: 2500, growth: 1.65,
    desc: 'Eine kleine Drohne kreist um dein Schiff und schießt mit.',
    apply: (s, l) => {
      s.wingmanDmg = 0.35 + 0.05 * l;
      s.wingmanRate = 1.2 + 0.12 * l;
    },
    show: (l) => (l === 0 ? 'keine' : `${((0.35 + 0.05 * l) * 100).toFixed(0)}% Schaden, ${(1.2 + 0.12 * l).toFixed(1)}/s`),
    req: { layer: 3 },
  },
  {
    id: 'laser', name: 'Lichtlanze', icon: 'laser', category: 'weapons', max: 10, baseCost: 40_000, growth: 1.75,
    desc: 'Dauerstrahl auf das nächste Ziel über dir.',
    apply: (s, l) => (s.laserDps = 30 * l * (1 + 0.1 * l)),
    show: (l) => (l === 0 ? 'keine' : `${(30 * l * (1 + 0.1 * l)).toFixed(0)} dps`),
    req: { layer: 5 },
  },

  // ───────────── Technik ─────────────
  {
    id: 'launchpad', name: 'Startrampe', icon: 'tower', category: 'tech', max: 12, baseCost: 100, growth: 1.55,
    desc: 'Mehr Startgeschwindigkeit, breiteres Perfekt-Feld, langsamere Nadel. Ab Stufe 6 und nach dem Orbit: Katapult-Start über die ersten Schichten hinweg.',
    apply: (s, l) => {
      // only counts once the 'catapult' achievement is unlocked (see computeStats)
      s.launchSkip = 0.06 * Math.max(0, l - 5);
      s.launchSpeed += 14 * l;
      s.perfectWindow += 0.004 * l;
      s.needleSpeed *= dm.pow(0.97, l);
    },
    show: (l, save) =>
      `Feld ${((0.03 + 0.004 * l) * 200).toFixed(0)}%` + (save?.achievements['catapult'] && l > 5 ? `, Katapult ${6 * (l - 5)}% vom Rekord` : ''),
  },
  {
    id: 'handling', name: 'Steuerdüsen', icon: 'thruster', category: 'tech', max: 10, baseCost: 80, growth: 1.55,
    desc: 'Schnelleres Seitwärtsmanövrieren.',
    apply: (s, l) => (s.handling *= 1 + 0.12 * l),
    show: (l) => `+${12 * l}% Wendigkeit`,
  },
  {
    id: 'magnet', name: 'Magnet', icon: 'magnet', category: 'tech', max: 12, baseCost: 80, growth: 1.55,
    desc: 'Zieht Schrott, Kanister und Sternenstaub an – jede Stufe weiter und mit mehr Zugkraft.',
    apply: (s, l) => {
      s.magnet += 22 * l;
      s.magnetPull += 0.3 * l;
    },
    show: (l) => `${40 + 22 * l} Radius, Zug x${(1 + 0.3 * l).toFixed(1)}`,
  },
  {
    id: 'salvage', name: 'Bergungsnetz', icon: 'coins', category: 'tech', max: 25, baseCost: 150, growth: 1.55,
    desc: 'Mehr Credits aus allem.',
    apply: (s, l) => (s.creditMul *= 1 + 0.08 * l),
    show: (l) => `+${8 * l}% Credits`,
  },
  {
    id: 'chain', name: 'Kettenreaktion', icon: 'chain', category: 'tech', max: 10, baseCost: 400, growth: 1.6,
    desc: 'Abschüsse kurz hintereinander bauen eine Combo auf (+5% Credits je Stufe). Längeres Zeitfenster, höheres Limit.',
    apply: (s, l) => {
      s.comboWindow += 0.12 * l;
      s.comboMax += 4 * l;
    },
    show: (l) => `max. x${(1 + 0.05 * (4 + 4 * l)).toFixed(1)}, ${(1 + 0.12 * l).toFixed(1)} s`,
    req: { layer: 1 },
  },
  {
    id: 'scoop', name: 'Treibstoffsammler', icon: 'scoop', category: 'tech', max: 8, baseCost: 350, growth: 1.7,
    desc: 'Zerstörte Ziele geben ein wenig Treibstoff zurück.',
    apply: (s, l) => (s.fuelPerKill += 0.05 * l),
    show: (l) => `+${(0.05 * l).toFixed(2)} s pro Abschuss`,
    req: { layer: 1 },
  },
  {
    id: 'scanner', name: 'Tiefenscanner', icon: 'radar', category: 'tech', max: 10, baseCost: 2500, growth: 1.7,
    desc: 'Mehr Sternenstaub, Ringe und Artefakte.',
    apply: (s, l) => (s.luck *= 1 + 0.15 * l),
    show: (l) => `+${15 * l}% Glück`,
    req: { layer: 3 },
  },
];

export const UPGRADE_BY_ID: Record<string, UpgradeDef> = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export function upgradeCost(u: UpgradeDef, level: number): number {
  return Math.ceil(u.baseCost * dm.pow(u.growth, level));
}

export function reqMet(r: Requirement | undefined, s: SaveData): boolean {
  if (!r) return true;
  if (r.layer !== undefined && s.stats.maxLayer < r.layer) return false;
  if (r.upgrade && (s.upgrades[r.upgrade[0]] ?? 0) < r.upgrade[1]) return false;
  if (r.achievement && !s.achievements[r.achievement]) return false;
  if (r.custom && !r.custom(s)) return false;
  return true;
}

export function reqText(r: Requirement | undefined, s: SaveData): string {
  if (!r) return '';
  const parts: string[] = [];
  if (r.layer !== undefined && s.stats.maxLayer < r.layer) {
    const l = LAYERS[r.layer];
    parts.push(`Erreiche ${l.secret ? '???' : l.name}`);
  }
  if (r.upgrade && (s.upgrades[r.upgrade[0]] ?? 0) < r.upgrade[1])
    parts.push(`${UPGRADE_BY_ID[r.upgrade[0]].name} Stufe ${r.upgrade[1]}`);
  if (r.achievement && !s.achievements[r.achievement]) parts.push('Erfolg nötig');
  if (r.custom && !r.custom(s)) parts.push(r.customText ?? '???');
  return parts.join(' · ');
}
