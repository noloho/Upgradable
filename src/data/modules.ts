// Gacha: “Kosmo-Kapseln” cost Sternenstaub and drop Modules (tiny stat bonuses)
// and cosmetics (skins, trails). Modules only polish the last few percent:
// the total bonus per stat from equipped modules is hard-capped at MODULE_CAP.

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export type ModuleStat =
  | 'thrust' | 'fuel' | 'hp' | 'damage' | 'fireRate' | 'credits' | 'drag' | 'magnet' | 'luck' | 'crit' | 'shield' | 'handling';

export const MODULE_CAP = 0.1; // +10% max per stat from all modules together
export const MODULE_MAX_LEVEL = 5;
export const PULL_COST = 20;
export const PULL10_COST = 180;
export const PITY_EPIC = 20; // guaranteed epic+ within 20 pulls
export const PITY_LEGENDARY = 80; // guaranteed legendary within 80 pulls

export const RARITY: Record<Rarity, { name: string; color: string; weight: number; perLevel: number; dupDust: number }> = {
  common: { name: 'Gewöhnlich', color: '#9aa6b2', weight: 70, perLevel: 0.004, dupDust: 2 },
  rare: { name: 'Selten', color: '#4aa3ff', weight: 23, perLevel: 0.007, dupDust: 5 },
  epic: { name: 'Episch', color: '#b45cff', weight: 6, perLevel: 0.011, dupDust: 15 },
  legendary: { name: 'Legendär', color: '#ffb000', weight: 1, perLevel: 0.016, dupDust: 50 },
};

export const STAT_NAMES: Record<ModuleStat, string> = {
  thrust: 'Schub', fuel: 'Treibstoff', hp: 'Hülle', damage: 'Schaden', fireRate: 'Feuerrate',
  credits: 'Credits', drag: 'Widerstand ↓', magnet: 'Magnet', luck: 'Glück', crit: 'Krit-Chance',
  shield: 'Schild', handling: 'Wendigkeit',
};

export interface ModuleDef {
  id: string;
  name: string;
  rarity: Rarity;
  /** One or two stats. The second (if any) gets half the bonus. */
  stats: ModuleStat[];
}

export const MODULES: ModuleDef[] = [
  // common
  { id: 'm_bolt', name: 'Verstärkte Schraube', rarity: 'common', stats: ['hp'] },
  { id: 'm_nozzle', name: 'Polierte Düse', rarity: 'common', stats: ['thrust'] },
  { id: 'm_can', name: 'Reservekanister', rarity: 'common', stats: ['fuel'] },
  { id: 'm_lens', name: 'Kratzfeste Linse', rarity: 'common', stats: ['damage'] },
  { id: 'm_spring', name: 'Schnellfeder', rarity: 'common', stats: ['fireRate'] },
  { id: 'm_coin', name: 'Glücksmünze', rarity: 'common', stats: ['credits'] },
  { id: 'm_wax', name: 'Rumpfwachs', rarity: 'common', stats: ['drag'] },
  { id: 'm_coil', name: 'Kupferspule', rarity: 'common', stats: ['magnet'] },
  { id: 'm_fin', name: 'Kleine Flosse', rarity: 'common', stats: ['handling'] },
  // rare
  { id: 'm_turbo', name: 'Turbolader', rarity: 'rare', stats: ['thrust', 'fuel'] },
  { id: 'm_scope', name: 'Zielfernrohr', rarity: 'rare', stats: ['crit', 'damage'] },
  { id: 'm_clover', name: 'Vierblättriges Kleeblatt', rarity: 'rare', stats: ['luck'] },
  { id: 'm_capacitor', name: 'Kondensator', rarity: 'rare', stats: ['shield', 'hp'] },
  { id: 'm_ledger', name: 'Buchhalter-Chip', rarity: 'rare', stats: ['credits', 'magnet'] },
  { id: 'm_gyro', name: 'Gyroskop', rarity: 'rare', stats: ['handling', 'drag'] },
  // epic
  { id: 'm_core', name: 'Fusionskern', rarity: 'epic', stats: ['thrust', 'damage'] },
  { id: 'm_cloak', name: 'Tarnhaut', rarity: 'epic', stats: ['drag', 'hp'] },
  { id: 'm_minigun', name: 'Rotationsmechanik', rarity: 'epic', stats: ['fireRate', 'crit'] },
  { id: 'm_horseshoe', name: 'Kosmisches Hufeisen', rarity: 'epic', stats: ['luck', 'credits'] },
  // legendary
  { id: 'm_heart', name: 'Herz eines Sterns', rarity: 'legendary', stats: ['thrust', 'fuel'] },
  { id: 'm_crown', name: 'Krone des Schrottkönigs', rarity: 'legendary', stats: ['credits', 'luck'] },
  { id: 'm_eye', name: 'Auge der Leere', rarity: 'legendary', stats: ['damage', 'crit'] },
];

export const MODULE_BY_ID: Record<string, ModuleDef> = Object.fromEntries(MODULES.map((m) => [m.id, m]));

// ───────── Cosmetics ─────────
export interface SkinDef {
  id: string;
  name: string;
  body: string;
  accent: string;
  window: string;
  rarity: Rarity;
  /** Not in the gacha pool; unlocked via secret / achievement. */
  special?: string;
}

export const SKINS: SkinDef[] = [
  { id: 'default', name: 'Werkslack', body: '#e8ecf2', accent: '#ff5b4a', window: '#58c7ff', rarity: 'common', special: 'Start' },
  { id: 'mint', name: 'Minze', body: '#b8f5d8', accent: '#1fa37a', window: '#ffffff', rarity: 'common' },
  { id: 'sunset', name: 'Abendrot', body: '#ffcf8a', accent: '#ff4d6d', window: '#6a2c70', rarity: 'common' },
  { id: 'navy', name: 'Marine', body: '#2b4c7e', accent: '#f2c14e', window: '#9bd1ff', rarity: 'rare' },
  { id: 'stealth', name: 'Tarnkappe', body: '#2a2d34', accent: '#5c6370', window: '#ff3b3b', rarity: 'rare' },
  { id: 'candy', name: 'Zuckerwatte', body: '#ffc6e0', accent: '#8bd3ff', window: '#ffffff', rarity: 'epic' },
  { id: 'gold', name: 'Vergoldet', body: '#ffd34d', accent: '#b8860b', window: '#fff8d6', rarity: 'legendary' },
  { id: 'retro', name: '8-Bit', body: '#00ff88', accent: '#ff00aa', window: '#000000', rarity: 'epic', special: 'Geheimcode' },
  { id: 'ghost', name: 'Geisterschiff', body: '#d9f2ff', accent: '#7fd6ff', window: '#0a1a2a', rarity: 'legendary', special: 'Fange den Geist' },
  { id: 'void', name: 'Leere', body: '#120018', accent: '#a020f0', window: '#ff00ff', rarity: 'legendary', special: 'Erreiche die Leere' },
];

export interface TrailDef {
  id: string;
  name: string;
  colors: string[];
  rarity: Rarity;
  special?: string;
}

export const TRAILS: TrailDef[] = [
  { id: 't_fire', name: 'Feuer', colors: ['#fff3b0', '#ffb000', '#ff4d00'], rarity: 'common', special: 'Start' },
  { id: 't_blue', name: 'Plasma', colors: ['#e0f7ff', '#4aa3ff', '#2340ff'], rarity: 'common' },
  { id: 't_green', name: 'Gift', colors: ['#eaffd0', '#7cff4a', '#0b8f3a'], rarity: 'rare' },
  { id: 't_pink', name: 'Bonbon', colors: ['#fff0fa', '#ff7ad9', '#a020f0'], rarity: 'epic' },
  { id: 't_rainbow', name: 'Regenbogen', colors: ['#ff4d4d', '#ffd34d', '#4dff88', '#4dc3ff', '#b84dff'], rarity: 'legendary' },
];

export const SKIN_BY_ID: Record<string, SkinDef> = Object.fromEntries(SKINS.map((s) => [s.id, s]));
export const TRAIL_BY_ID: Record<string, TrailDef> = Object.fromEntries(TRAILS.map((t) => [t.id, t]));
