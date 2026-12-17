// The sky is split into layers. Each layer has its own physics, colours, enemies and rewards.
// World units (u) are what the simulation uses; `kmTop` is what the player sees.
// Every layer is a fixed number of world units tall, so later layers do not take
// forever to cross, but each one is noticeably harder (more enemies, tougher, …).
import * as dm from '../dmath';

export interface Layer {
  id: string;
  name: string;
  /** Height of this layer in world units. */
  units: number;
  /** Displayed altitude at the top of the layer (meters). */
  mTop: number;
  gravity: number; // u/s²
  density: number; // drag multiplier
  skyTop: string;
  skyBottom: string;
  /** 0..1 how visible stars are. */
  stars: number;
  /** Credits per world unit climbed for the first time in a run. */
  creditPerUnit: number;
  /** Credits + stardust awarded the first time ever reaching the layer. */
  firstReach: { credits: number; stardust: number };
  /** Enemy / obstacle types that spawn here with weights. */
  spawns: Array<[string, number]>;
  /** Average spawned obstacles per 100 units of climb. */
  spawnRate: number;
  /** Hidden name until reached. */
  secret?: boolean;
  /** Ambient decoration kind. */
  deco: 'clouds' | 'highclouds' | 'aurora' | 'stars' | 'moon' | 'asteroids' | 'void' | 'edge' | 'hills';
}

export const LAYERS: Layer[] = [
  {
    id: 'meadow', name: 'Niedere Luft', units: 300, mTop: 2_000, gravity: 40, density: 1,
    skyTop: '#6fb7ff', skyBottom: '#bfe6ff', stars: 0, creditPerUnit: 0.25,
    firstReach: { credits: 0, stardust: 0 },
    spawns: [['bird', 6], ['balloon', 3], ['drone', 1]], spawnRate: 2.2, deco: 'hills',
  },
  {
    id: 'clouds', name: 'Wolkenmeer', units: 400, mTop: 12_000, gravity: 36, density: 0.9,
    skyTop: '#3f86d6', skyBottom: '#6fb7ff', stars: 0, creditPerUnit: 0.3,
    firstReach: { credits: 60, stardust: 5 },
    spawns: [['bird', 3], ['balloon', 3], ['plane', 3], ['drone', 2]], spawnRate: 2.4, deco: 'clouds',
  },
  {
    id: 'strato', name: 'Stratosphäre', units: 650, mTop: 50_000, gravity: 32, density: 0.8,
    skyTop: '#1b3f8f', skyBottom: '#3f86d6', stars: 0.1, creditPerUnit: 0.35,
    firstReach: { credits: 200, stardust: 10 },
    spawns: [['weather', 4], ['plane', 2], ['jet', 3], ['drone', 2]], spawnRate: 2.4, deco: 'highclouds',
  },
  {
    id: 'meso', name: 'Mesosphäre', units: 950, mTop: 85_000, gravity: 28, density: 0.72,
    skyTop: '#0e1d4f', skyBottom: '#1b3f8f', stars: 0.35, creditPerUnit: 0.42,
    firstReach: { credits: 500, stardust: 15 },
    spawns: [['meteor', 5], ['jet', 2], ['weather', 1], ['mine', 1]], spawnRate: 2.2, deco: 'highclouds',
  },
  {
    id: 'thermo', name: 'Thermosphäre', units: 1350, mTop: 600_000, gravity: 24, density: 0.65,
    skyTop: '#060c2a', skyBottom: '#0e1d4f', stars: 0.7, creditPerUnit: 0.5,
    firstReach: { credits: 1000, stardust: 20 },
    spawns: [['meteor', 3], ['satellite', 4], ['junk', 4], ['mine', 2]], spawnRate: 2, deco: 'aurora',
  },
  {
    id: 'orbit', name: 'Orbit', units: 1850, mTop: 2_000_000, gravity: 19, density: 0.59,
    skyTop: '#02040f', skyBottom: '#060c2a', stars: 1, creditPerUnit: 0.6,
    firstReach: { credits: 2000, stardust: 30 },
    spawns: [['satellite', 3], ['junk', 6], ['mine', 3], ['station', 1]], spawnRate: 1.8, deco: 'stars',
  },
  {
    id: 'lunar', name: 'Mondbahn', units: 2500, mTop: 8_000_000, gravity: 15, density: 0.53,
    skyTop: '#010208', skyBottom: '#02040f', stars: 1, creditPerUnit: 0.7,
    firstReach: { credits: 4000, stardust: 40 },
    spawns: [['asteroid', 5], ['junk', 2], ['mine', 3], ['drone2', 3]], spawnRate: 1.6, deco: 'moon',
  },
  {
    id: 'belt', name: 'Asteroidengürtel', units: 3300, mTop: 25_000_000, gravity: 11, density: 0.48,
    skyTop: '#05010a', skyBottom: '#010208', stars: 1, creditPerUnit: 0.82,
    firstReach: { credits: 8000, stardust: 60 },
    spawns: [['asteroid', 8], ['bigrock', 3], ['drone2', 3], ['mine', 2]], spawnRate: 1.5, deco: 'asteroids',
  },
  {
    id: 'void', name: 'Die Leere', units: 4300, mTop: 100_000_000, gravity: 8, density: 0.44,
    skyTop: '#000000', skyBottom: '#05010a', stars: 0.4, creditPerUnit: 0.95,
    firstReach: { credits: 15000, stardust: 100 },
    spawns: [['voidling', 6], ['bigrock', 2], ['drone2', 3], ['mine', 2]], spawnRate: 1.4, deco: 'void', secret: true,
  },
  {
    id: 'edge', name: 'Rand der Karte', units: 1_000_000, mTop: 100_000_000_000, gravity: 5, density: 0.4,
    skyTop: '#120018', skyBottom: '#000000', stars: 0.8, creditPerUnit: 1.1,
    firstReach: { credits: 30000, stardust: 250 },
    spawns: [['voidling', 5], ['eye', 1], ['bigrock', 2], ['drone2', 2]], spawnRate: 1.3, deco: 'edge', secret: true,
  },
];

/** World-unit Y where each layer starts. */
export const LAYER_START: number[] = (() => {
  const out: number[] = [];
  let y = 0;
  for (const l of LAYERS) {
    out.push(y);
    y += l.units;
  }
  return out;
})();

export function layerIndexAt(y: number): number {
  for (let i = LAYERS.length - 1; i >= 0; i--) if (y >= LAYER_START[i]) return i;
  return 0;
}

/** Fraction (0..1) through the current layer. */
export function layerProgress(y: number): number {
  const i = layerIndexAt(y);
  return Math.min(1, (y - LAYER_START[i]) / LAYERS[i].units);
}

/** World units -> displayed meters (piecewise, geometric inside a layer for a nice “speed-up” feeling). */
export function unitsToMeters(y: number): number {
  if (y <= 0) return 0;
  const i = layerIndexAt(y);
  const t = layerProgress(y);
  const mBottom = i === 0 ? 0 : LAYERS[i - 1].mTop;
  const mTop = LAYERS[i].mTop;
  if (i === 0) return mTop * t;
  // geometric interpolation feels right when layers span orders of magnitude
  return mBottom * dm.pow(mTop / mBottom, t);
}

/** Smoothly interpolated physics at a height. */
export function physicsAt(y: number): { gravity: number; density: number } {
  const i = layerIndexAt(y);
  const t = layerProgress(y);
  const a = LAYERS[i];
  const b = LAYERS[Math.min(i + 1, LAYERS.length - 1)];
  return {
    gravity: a.gravity + (b.gravity - a.gravity) * t,
    density: a.density + (b.density - a.density) * t,
  };
}
