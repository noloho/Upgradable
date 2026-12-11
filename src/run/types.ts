export interface RunResult {
  maxAlt: number; // world units
  /** Fastest climb of the flight (displayed km/h, catapult excluded). */
  topSpeedKmh: number;
  /** Flew on past the edge in endless mode. */
  endless: boolean;
  /** Endless distance past the edge in displayed meters (leaderboard score). */
  endlessMeters: number;
  /** Endless sector reached (1-based, 0 if not endless). */
  sector: number;
  maxMeters: number;
  endMeters: number;
  maxLayer: number;
  newLayers: number[];
  kills: number;
  killsByType: Record<string, number>;
  bossKills: number;
  creditsAltitude: number;
  creditsKills: number;
  creditsPickups: number;
  creditsBonus: number;
  credits: number;
  stardust: number;
  perfectLaunch: boolean;
  launchQuality: number;
  rings: number;
  fuelPickups: number;
  scrapPickups: number;
  died: boolean;
  damageTaken: number;
  hpLeft: number; // fraction
  /** Fuel fraction left when first reaching the cloud layer (-1 if never). */
  fuelAtClouds: number;
  nitroTime: number;
  bestCombo: number;
  shockKills: number;
  bounces: number;
  reserveUsed: number;
  /** Every reserve charge was fired this run. */
  reserveAllUsed: boolean;
  /** Altitude covered by the launch catapult (world units). */
  skipped: number;
  shotsFired: number;
  wiggles: number;
  /** Seconds the engine was deliberately switched off while fuel was left. */
  cutTime: number;
  duration: number;
  artifacts: string[];
  ghost: boolean;
  newRecord: boolean;
}

export interface Enemy {
  type: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  dmg: number;
  reward: number;
  rot: number;
  spin: number;
  hitFlash: number;
  fireT: number;
  big: boolean;
  seed: number;
  dead: boolean;
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  life: number;
  crit: boolean;
  enemy: boolean;
}

export interface Missile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  life: number;
  target: Enemy | null;
}

export type PickupKind = 'scrap' | 'fuel' | 'nitro' | 'dust' | 'ring' | 'artifact' | 'repair';

export interface Pickup {
  kind: PickupKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  r: number;
  id?: string; // artifact id
  taken: boolean;
  t: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  grow: number;
  glow?: boolean;
}

export interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  size: number;
}
