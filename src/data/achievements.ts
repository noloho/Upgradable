// Achievements = medals in the trophy room. Many are tiered (bronze → platinum),
// some are hidden until unlocked.

import type { SaveData } from '../save';
import type { RunResult } from '../run/types';
import { LAYERS } from './layers';
import { UPGRADES } from './upgrades';
import { ARTIFACTS } from './artifacts';
import { MODULES, MODULE_MAX_LEVEL, SKINS } from './modules';

export type Tier = 'bronze' | 'silver' | 'gold' | 'platinum';
export type AchCategory = 'height' | 'combat' | 'economy' | 'collect' | 'skill' | 'secret';

export const ACH_CATEGORY_NAMES: Record<AchCategory, string> = {
  height: 'Höhe', combat: 'Kampf', economy: 'Wirtschaft', collect: 'Sammeln', skill: 'Können', secret: 'Geheim',
};

export const TIER_COLORS: Record<Tier, string> = {
  bronze: '#cd7f32', silver: '#c0c7d0', gold: '#ffcc33', platinum: '#7fe7ff',
};

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  category: AchCategory;
  tier: Tier;
  hidden?: boolean;
  reward: { credits?: number; stardust?: number };
  /** Checked after every run (run given) and after shop actions (run undefined). */
  check: (s: SaveData, run?: RunResult) => boolean;
  /** Optional progress for the UI. */
  progress?: (s: SaveData) => [number, number];
}

const TIERS: Tier[] = ['bronze', 'silver', 'gold', 'platinum'];

function tiered(
  idBase: string,
  names: string[],
  category: AchCategory,
  goals: number[],
  value: (s: SaveData) => number,
  descFn: (g: number) => string,
  rewards: Array<{ credits?: number; stardust?: number }>,
): AchievementDef[] {
  return goals.map((g, i) => ({
    id: `${idBase}_${i + 1}`,
    name: names[i],
    desc: descFn(g),
    category,
    tier: TIERS[Math.min(i, 3)],
    reward: rewards[i] ?? {},
    check: (s) => value(s) >= g,
    progress: (s) => [Math.min(value(s), g), g],
  }));
}

const sumUpgrades = (s: SaveData) => Object.values(s.upgrades).reduce((a, b) => a + b, 0);

const LAYER_NAMES = ['', 'Über den Wolken', 'Dünne Luft', 'Sternschnuppenjäger', 'Polarlicht', 'Schwerelos', 'Mondsüchtig', 'Steinschlag', 'Ins Nichts', 'Am Ende der Welt'];
const LAYER_TIERS: Tier[] = ['bronze', 'bronze', 'bronze', 'silver', 'silver', 'gold', 'gold', 'gold', 'platinum', 'platinum'];

export const ACHIEVEMENTS: AchievementDef[] = [
  // ───── Höhe ─────
  ...LAYERS.slice(1).map((l, idx): AchievementDef => {
    const i = idx + 1;
    return {
      id: `layer_${i}`,
      name: LAYER_NAMES[i],
      desc: `Erreiche ${l.secret ? '???' : l.name}.`,
      category: 'height',
      tier: LAYER_TIERS[i],
      hidden: l.secret,
      reward: { stardust: 5 + i * 5 },
      check: (s: SaveData) => s.stats.maxLayer >= i,
    };
  }),
  ...tiered('climb', ['Höhenmesser', 'Bergsteiger', 'Himmelsstürmer', 'Lichtjahr-Pendler'], 'height',
    [5_000, 50_000, 500_000, 5_000_000], (s) => s.stats.totalClimb, (g) => `Steige insgesamt ${g.toLocaleString('de')} Einheiten.`,
    [{ credits: 200 }, { credits: 5_000 }, { stardust: 30 }, { stardust: 100 }]),
  ...tiered('runs', ['Erstflug', 'Vielflieger', 'Stammgast', 'Inventar'], 'height',
    [1, 50, 250, 1000], (s) => s.stats.runs, (g) => `Starte ${g} Mal.`,
    [{ credits: 50 }, { stardust: 10 }, { stardust: 25 }, { stardust: 60 }]),

  // ───── Kampf ─────
  ...tiered('kills', ['Schießbude', 'Kammerjäger', 'Flakbatterie', 'Weltraumschrecken'], 'combat',
    [100, 1_000, 10_000, 100_000], (s) => s.stats.totalKills, (g) => `Zerstöre insgesamt ${g.toLocaleString('de')} Ziele.`,
    [{ credits: 300 }, { stardust: 15 }, { stardust: 40 }, { stardust: 120 }]),
  ...tiered('runkills', ['Aufgeräumt', 'Säuberung', 'Feuerwerk'], 'combat',
    [30, 120, 400], (s) => s.stats.bestKillsRun, (g) => `Zerstöre ${g} Ziele in einem Flug.`,
    [{ credits: 500 }, { stardust: 20 }, { stardust: 50 }]),
  ...tiered('sat', ['Kessler-Syndrom', 'Weltraumschrott', 'Orbitale Müllabfuhr'], 'combat',
    [25, 250, 2500], (s) => (s.stats.kills['satellite'] ?? 0) + (s.stats.kills['junk'] ?? 0), (g) => `Zerstöre ${g} Satelliten oder Schrottteile.`,
    [{ stardust: 10 }, { stardust: 30 }, { stardust: 80 }]),
  ...tiered('rock', ['Steinmetz', 'Bergbau AG', 'Planetenknacker'], 'combat',
    [50, 500, 5000], (s) => (s.stats.kills['asteroid'] ?? 0) + (s.stats.kills['bigrock'] ?? 0) + (s.stats.kills['meteor'] ?? 0), (g) => `Zerstöre ${g} Meteore oder Asteroiden.`,
    [{ stardust: 10 }, { stardust: 30 }, { stardust: 80 }]),
  {
    id: 'boss_1', name: 'Großwildjäger', desc: 'Zerstöre eine Raumstation oder einen Riesenfelsen.', category: 'combat', tier: 'silver',
    reward: { stardust: 20 }, check: (s) => s.stats.bossKills >= 1,
  },

  // ───── Wirtschaft ─────
  ...tiered('earn', ['Taschengeld', 'Unternehmer', 'Magnat', 'Schrottkönig'], 'economy',
    [1_000, 100_000, 10_000_000, 1_000_000_000], (s) => s.stats.creditsEarned, (g) => `Verdiene insgesamt ${g.toLocaleString('de')} Credits.`,
    [{ stardust: 5 }, { stardust: 20 }, { stardust: 50 }, { stardust: 150 }]),
  ...tiered('runearn', ['Zahltag', 'Jackpot', 'Goldader'], 'economy',
    [1_000, 50_000, 2_000_000], (s) => s.stats.bestRunCredits, (g) => `Verdiene ${g.toLocaleString('de')} Credits in einem Flug.`,
    [{ stardust: 5 }, { stardust: 25 }, { stardust: 60 }]),
  ...tiered('buy', ['Schrauber', 'Tüftler', 'Ingenieur', 'Chefkonstrukteur'], 'economy',
    [10, 60, 150, 250], sumUpgrades, (g) => `Kaufe insgesamt ${g} Upgrade-Stufen.`,
    [{ credits: 100 }, { stardust: 15 }, { stardust: 40 }, { stardust: 100 }]),
  {
    id: 'maxone', name: 'Am Anschlag', desc: 'Bringe ein Upgrade auf die Maximalstufe.', category: 'economy', tier: 'silver',
    reward: { stardust: 15 }, check: (s) => UPGRADES.some((u) => (s.upgrades[u.id] ?? 0) >= u.max),
  },
  {
    id: 'maxall', name: 'Komplettist', desc: 'Bringe ALLE Upgrades auf die Maximalstufe.', category: 'economy', tier: 'platinum',
    reward: { stardust: 500 }, check: (s) => UPGRADES.every((u) => (s.upgrades[u.id] ?? 0) >= u.max),
    progress: (s) => [UPGRADES.filter((u) => (s.upgrades[u.id] ?? 0) >= u.max).length, UPGRADES.length],
  },
  ...tiered('crush', ['Schrottpresse', 'Presswerk'], 'economy',
    [5, 50], (s) => s.stats.crusherUses, (g) => `Benutze die Schrottpresse ${g} Mal.`, [{ credits: 500 }, { stardust: 25 }]),

  // ───── Sammeln ─────
  ...tiered('pulls', ['Kapselöffner', 'Sammelfieber', 'Gacha-Guru'], 'collect',
    [10, 50, 250], (s) => s.stats.pulls, (g) => `Öffne ${g} Kosmo-Kapseln.`,
    [{ stardust: 10 }, { stardust: 30 }, { stardust: 80 }]),
  {
    id: 'legend', name: 'Legendär!', desc: 'Ziehe ein legendäres Modul.', category: 'collect', tier: 'gold',
    reward: { credits: 5000 }, check: (s) => s.stats.legendaries >= 1,
  },
  {
    id: 'modmax', name: 'Feinschliff', desc: `Bringe ein Modul auf Stufe ${MODULE_MAX_LEVEL}.`, category: 'collect', tier: 'gold',
    reward: { stardust: 40 }, check: (s) => Object.values(s.modules).some((l) => l >= MODULE_MAX_LEVEL),
  },
  {
    id: 'modall', name: 'Modulbibliothek', desc: 'Besitze jedes Modul.', category: 'collect', tier: 'platinum',
    reward: { stardust: 200 }, check: (s) => MODULES.every((m) => (s.modules[m.id] ?? 0) > 0),
    progress: (s) => [MODULES.filter((m) => (s.modules[m.id] ?? 0) > 0).length, MODULES.length],
  },
  ...tiered('art', ['Fundstück', 'Kurator', 'Museumsdirektor'], 'collect',
    [1, 5, ARTIFACTS.length], (s) => Object.keys(s.artifacts).length, (g) => `Finde ${g} Artefakt${g === 1 ? '' : 'e'}.`,
    [{ stardust: 10 }, { stardust: 40 }, { stardust: 150 }]),
  ...tiered('skins', ['Neuer Lack', 'Modeschau'], 'collect',
    [3, SKINS.length], (s) => Object.keys(s.skins).length, (g) => `Besitze ${g} Lackierungen.`,
    [{ stardust: 10 }, { stardust: 100 }]),

  // ───── Können ─────
  ...tiered('perfect', ['Gutes Timing', 'Zündmeister', 'Uhrwerk'], 'skill',
    [1, 25, 150], (s) => s.stats.perfectLaunches, (g) => `${g}× Perfekter Start.`,
    [{ credits: 100 }, { stardust: 15 }, { stardust: 40 }]),
  ...tiered('streak', ['Serie', 'Unfehlbar'], 'skill',
    [5, 20], (s) => s.stats.bestPerfectStreak, (g) => `${g} Perfekte Starts in Folge.`, [{ stardust: 15 }, { stardust: 60 }]),
  ...tiered('rings', ['Ringfänger', 'Akrobat', 'Ringmeister'], 'skill',
    [10, 150, 1000], (s) => s.stats.rings, (g) => `Fliege durch ${g} Boost-Ringe.`,
    [{ credits: 200 }, { stardust: 20 }, { stardust: 60 }]),
  {
    id: 'untouch', name: 'Unberührbar', desc: 'Erreiche die Mesosphäre ohne Schaden zu nehmen.', category: 'skill', tier: 'gold',
    reward: { stardust: 40 }, check: (_s, r) => !!r && r.maxLayer >= 3 && r.damageTaken === 0,
  },
  {
    id: 'saver', name: 'Sparfuchs', desc: 'Erreiche die Mesosphäre und schalte dabei mindestens 6 s lang den Schub ab (S), um Treibstoff zu sparen.', category: 'skill', tier: 'silver',
    reward: { stardust: 15 }, check: (_s, r) => !!r && r.maxLayer >= 3 && r.cutTime >= 6,
  },
  {
    id: 'nobreak', name: 'Ohne Nitro', desc: 'Erreiche den Orbit ohne Nitro zu benutzen.', category: 'skill', tier: 'gold',
    reward: { stardust: 40 }, check: (_s, r) => !!r && r.maxLayer >= 5 && r.nitroTime === 0,
  },
  {
    id: 'lastbreath', name: 'Mit letzter Kraft', desc: 'Beende einen Flug mit weniger als 5% Hülle – aber lebendig.', category: 'skill', tier: 'silver',
    reward: { stardust: 15 }, check: (_s, r) => !!r && !r.died && r.hpLeft > 0 && r.hpLeft < 0.05,
  },

  ...tiered('combo', ['Kettenreaktion', 'Dominoeffekt', 'Endlosschleife'], 'skill',
    [15, 40, 100], (s) => s.stats.bestCombo, (g) => `Erreiche eine ${g}er-Combo.`,
    [{ stardust: 15 }, { stardust: 35 }, { stardust: 80 }]),
  ...tiered('shock', ['Druckwelle', 'Erdbeben'], 'combat',
    [50, 750], (s) => s.stats.shockKills, (g) => `Zerstöre ${g} Ziele mit der Schockwelle.`,
    [{ stardust: 15 }, { stardust: 50 }]),
  ...tiered('bounce', ['Flummi', 'Gummiball', 'Pinball-Profi'], 'skill',
    [25, 300, 2000], (s) => s.stats.bounces, (g) => `Pralle ${g} Mal von Gegnern ab.`,
    [{ stardust: 10 }, { stardust: 30 }, { stardust: 70 }]),
  ...tiered('nitro', ['Nitro-Fan', 'Nitro-Junkie'], 'skill',
    [60, 900], (s) => s.stats.nitroTime, (g) => `Brenne insgesamt ${g} s Nitro.`,
    [{ stardust: 10 }, { stardust: 40 }]),
  {
    id: 'catapult', name: 'Katapult', desc: 'Erreiche den Orbit und baue die Startrampe auf Stufe 6 aus. Schaltet den Katapult-Start frei.', category: 'height', tier: 'silver',
    reward: { stardust: 30 }, check: (s) => s.stats.maxLayer >= 5 && (s.upgrades['launchpad'] ?? 0) >= 6,
  },
  {
    id: 'speed100', name: 'Eiliger Entdecker', desc: 'Erreiche den Rand der Karte in höchstens 100 Starts.', category: 'skill', tier: 'silver',
    reward: { stardust: 50 }, check: (s) => (s.layerRuns[LAYERS.length - 1] ?? Infinity) <= 100,
  },
  {
    id: 'speed70', name: 'Speedrunner', desc: 'Erreiche den Rand der Karte in höchstens 70 Starts.', category: 'skill', tier: 'gold', hidden: true,
    reward: { stardust: 120 }, check: (s) => (s.layerRuns[LAYERS.length - 1] ?? Infinity) <= 70,
  },
  {
    id: 'clutch', name: 'Rettung in letzter Sekunde', desc: 'Zünde alle Reserveraketen in einem Flug und erreiche dabei eine neue Schicht.', category: 'skill', tier: 'gold',
    reward: { stardust: 40 }, check: (_s, r) => !!r && r.reserveAllUsed && r.newLayers.length > 0,
  },

  // ───── Geheim ─────
  {
    id: 'pacifist', name: 'Pazifist', desc: 'Erreiche die Stratosphäre mit abgeschalteten Waffen (F).', category: 'secret', tier: 'gold', hidden: true,
    reward: { stardust: 50 }, check: (_s, r) => !!r && r.maxLayer >= 2 && r.shotsFired === 0,
  },
  {
    id: 'kamikaze', name: 'Kamikaze', desc: 'Werde unterhalb von 500 m zerstört.', category: 'secret', tier: 'bronze', hidden: true,
    reward: { stardust: 10 }, check: (_s, r) => !!r && r.died && r.endMeters < 500,
  },
  {
    id: 'leet', name: 'Elite', desc: 'Beende einen Flug auf genau 1337 m.', category: 'secret', tier: 'gold', hidden: true,
    reward: { stardust: 77 }, check: (_s, r) => !!r && Math.floor(r.maxMeters) === 1337,
  },
  {
    id: 'konami', name: 'Retro-Gamer', desc: 'Gib im Hangar einen gewissen Code ein.', category: 'secret', tier: 'gold', hidden: true,
    reward: { stardust: 30 }, check: (s) => !!s.flags['konami'],
  },
  {
    id: 'moonclick', name: 'Mondanbeter', desc: 'Klicke im Hangar 7× auf den Mond.', category: 'secret', tier: 'silver', hidden: true,
    reward: { stardust: 20 }, check: (s) => !!s.flags['moonclick'],
  },
  {
    id: 'ghost', name: 'Geisterjäger', desc: 'Zerstöre das Geisterschiff.', category: 'secret', tier: 'platinum', hidden: true,
    reward: { stardust: 100 }, check: (s) => !!s.flags['ghost'],
  },
  {
    id: 'wiggle', name: 'Unentschlossen', desc: 'Wechsle in einem Flug 40× die Richtung.', category: 'secret', tier: 'bronze', hidden: true,
    reward: { stardust: 10 }, check: (_s, r) => !!r && r.wiggles >= 40,
  },
  {
    id: 'early', name: 'Frühstarter', desc: 'Zünde, während die Nadel ganz links steht.', category: 'secret', tier: 'bronze', hidden: true,
    reward: { stardust: 10 }, check: (_s, r) => !!r && r.launchQuality < 0.03,
  },
  {
    id: 'minimal', name: 'Minimalist', desc: 'Erreiche die Mesosphäre ohne ein einziges Waffen-Upgrade.', category: 'secret', tier: 'gold', hidden: true,
    reward: { stardust: 50 },
    check: (s, r) => !!r && r.maxLayer >= 3 && UPGRADES.filter((u) => u.category === 'weapons').every((u) => !(s.upgrades[u.id] > 0)),
  },
  {
    id: 'stubborn', name: 'Stehaufmännchen', desc: 'Werde 25 Mal zerstört.', category: 'secret', tier: 'silver', hidden: true,
    reward: { stardust: 20 }, check: (s) => s.stats.deaths >= 25,
  },
];

export const ACH_BY_ID: Record<string, AchievementDef> = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
