// All sprites of the game as pixel grids. One character = one palette colour (see PAL in pixel.ts).
// Digits are per-sprite swap colours (ship skins, balloon colours, drone variants …).
// To replace a sprite with real art later: keep the key, swap the grid for an image (see docs/sprites.md).

import { PAL, sprite, fromGrid, outlined, emptyGrid, rockGrid, cloudGrid, shadeHex, type Sprite } from './pixel';
import type { SkinDef } from '../data/modules';

// ───────────────────────── ship ─────────────────────────

const SHIP = [
  '.....3.....',
  '....334....',
  '...33344...',
  '...11112...',
  '...16512...',
  '...15512...',
  '...11112...',
  '...11112...',
  '...34442...',
  '...11112...',
  '..3111124..',
  '.331111244.',
  '.33.kgk.44.',
  '....kgk....',
];

const BOOSTER = ['.3.', '334', 'wWw', 'wWw', 'wWw', 'www', 'www', 'kgk'];

/** Shear the grid a little so the ship leans into turns without blurry rotation. */
function lean(rows: string[], dir: number): string[] {
  if (!dir) return rows;
  const mid = rows.length / 2;
  return rows.map((r, y) => {
    const s = Math.round((dir * (mid - y)) / 5);
    if (s > 0) return '.'.repeat(s) + r.slice(0, r.length - s);
    if (s < 0) return r.slice(-s) + '.'.repeat(-s);
    return r;
  });
}

function skinPal(skin: Pick<SkinDef, 'body' | 'accent' | 'window'>): Record<string, string> {
  return {
    '1': skin.body, '2': shadeHex(skin.body, 0.72), '3': skin.accent, '4': shadeHex(skin.accent, 0.68),
    '5': skin.window, '6': shadeHex(skin.window, 1.45),
  };
}

/** Visible add-ons from upgrades. Purely cosmetic – the hitbox never changes. */
export interface ShipGear {
  spike: number; // Rammsporn: metal nose
  rivets: number; // Panzerung: riveted body
  plates: boolean; // Reaktivplatten: side plates
  fins: boolean; // Aerodynamik: longer fins
  thrusters: boolean; // Steuerdüsen: side nozzles
  guns: number; // Zusatzläufe: barrels at the nose
  nozzle: number; // Haupttriebwerk: wider / glowing nozzle
  emitter: boolean; // Schildgenerator
  band: boolean; // Zweite Stufe: extra stage band
}

export function shipGear(up: Record<string, number>): ShipGear {
  const l = (id: string) => up[id] ?? 0;
  return {
    spike: l('ram') >= 6 ? 2 : l('ram') >= 1 ? 1 : 0,
    rivets: l('hull') >= 12 ? 2 : l('hull') >= 5 ? 1 : 0,
    plates: l('plating') >= 1,
    fins: l('aero') >= 4,
    thrusters: l('handling') >= 4,
    guns: l('barrels') >= 3 ? 2 : l('barrels') >= 1 ? 1 : 0,
    nozzle: l('engine') >= 15 ? 2 : l('engine') >= 10 ? 1 : 0,
    emitter: l('shield') >= 1,
    band: l('stage2') >= 1,
  };
}

function gearKey(g?: ShipGear): string {
  if (!g) return '-';
  return `${g.spike}${g.rivets}${+g.plates}${+g.fins}${+g.thrusters}${g.guns}${g.nozzle}${+g.emitter}${+g.band}`;
}

function setPx(rows: string[], y: number, x: number, c: string) {
  const r = rows[y];
  rows[y] = r.slice(0, x) + c + r.slice(x + 1);
}

function gearedShip(g?: ShipGear): string[] {
  const r = [...SHIP];
  if (!g) return r;
  if (g.fins) {
    r[11] = '33311112444';
    r[12] = '33..kgk..44';
  }
  if (g.band) r[10] = '..3344424..';
  if (g.rivets >= 1) {
    setPx(r, 7, 4, 'G');
    setPx(r, 7, 6, 'G');
  }
  if (g.rivets >= 2) {
    setPx(r, 9, 4, 'G');
    setPx(r, 9, 6, 'G');
  }
  if (g.plates) for (const y of [6, 7]) {
    setPx(r, y, 2, 'g');
    setPx(r, y, 8, 'g');
  }
  if (g.thrusters) {
    setPx(r, 9, 2, 'g');
    setPx(r, 9, 8, 'g');
  }
  if (g.guns >= 1) {
    setPx(r, 3, 2, 'g');
    setPx(r, 3, 8, 'g');
  }
  if (g.guns >= 2) {
    setPx(r, 2, 2, 'G');
    setPx(r, 2, 8, 'G');
  }
  if (g.spike >= 1) setPx(r, 0, 5, 'W');
  if (g.spike >= 2) setPx(r, 1, 5, 'G');
  if (g.emitter) setPx(r, 9, 5, 'c');
  if (g.nozzle >= 1) {
    r[12] = r[12].slice(0, 3) + 'kgGgk' + r[12].slice(8);
    r[13] = '...kgggk...';
  }
  if (g.nozzle >= 2) setPx(r, 13, 5, 'O');
  return r;
}

const shipCache = new Map<string, Sprite>();
export function shipSprite(skin: Pick<SkinDef, 'id' | 'body' | 'accent' | 'window'>, leanDir = 0, gear?: ShipGear): Sprite {
  const key = `${skin.id}:${leanDir}:${gearKey(gear)}`;
  let s = shipCache.get(key);
  if (!s) {
    s = sprite(lean(gearedShip(gear), leanDir), { pal: skinPal(skin) });
    shipCache.set(key, s);
  }
  return s;
}

const boosterCache = new Map<string, Sprite>();
export function boosterSprite(skin: Pick<SkinDef, 'id' | 'body' | 'accent' | 'window'>): Sprite {
  let s = boosterCache.get(skin.id);
  if (!s) {
    s = sprite(BOOSTER, { pal: skinPal(skin) });
    boosterCache.set(skin.id, s);
  }
  return s;
}

export const GHOST_SKIN = { id: '__ghost', body: '#d9f2ff', accent: '#8fd8ff', window: '#14121c' };

// ───────────────────────── enemies ─────────────────────────

const BIRD_A = ['#...#', '.#.#.', '..#..'];
const BIRD_B = ['..#..', '.#.#.', '#...#'];

const BALLOON = [
  '...xxx...',
  '.xxxxxxx.',
  '.xWxxxxX.',
  'xWxxxxxXX',
  'xxxxxxxXX',
  'xxxxxxXXX',
  '.xxxxXXX.',
  '..xXXXX..',
  '...XXX...',
  '....k....',
  '....k....',
  '...DdD...',
  '...DDD...',
];

const DRONE_A = [
  'www.....www',
  '.7.......7.',
  '.777777777.',
  '..7888887..',
  '..7898887..',
  '...77777...',
];
const DRONE_B = [
  '.w.......w.',
  '.7.......7.',
  '.777777777.',
  '..7888887..',
  '..7888887..',
  '...77777...',
];

const PLANE = [
  '.R.............',
  '.RR....RRRR....',
  '.RYYYYYYYYYYYd.',
  'RRYYYYYYYYYYYdk',
  '.RdddddYYYYYd..',
  '.......RRRR....',
];

const JET = [
  '.g................',
  '.gg.....gg........',
  '.gGGGGGGGGGGGcc...',
  'ggGGGGGGGGGGGGGGw.',
  '.ggggggGGGGGGGg...',
  '.......gg.........',
];

const MINE = [
  '....g....',
  '.g.kkk.g.',
  '..kGGGk..',
  '.kGG9GGk.',
  'gkG999Gkg',
  '.kGG9GGk.',
  '..kGGGk..',
  '.g.kkk.g.',
  '....g....',
];

const SATELLITE = [
  '........k........',
  'BbBbBb.YYY.BbBbBb',
  'bBbBbBkYyYkbBbBbB',
  'BbBbBb.YYY.BbBbBb',
  '........d........',
];

function stationGrid(): (string | null)[][] {
  const w = 39;
  const h = 19;
  const g = emptyGrid(w, h);
  const set = (x: number, y: number, c: string) => {
    if (x >= 0 && x < w && y >= 0 && y < h) g[y][x] = c;
  };
  // solar wings
  for (let x = 0; x < 13; x++)
    for (let y = 6; y < 13; y++) {
      const c = (x + y) % 2 ? PAL.B : PAL.b;
      set(x, y, x % 4 === 3 ? PAL.N : c);
      set(w - 1 - x, y, x % 4 === 3 ? PAL.N : c);
    }
  for (let x = 12; x < w - 12; x++) set(x, 9, PAL.g);
  // ring + hub
  const cx = 19;
  const cy = 9;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - cx, (y - cy) * 1.05);
      if (d <= 9.5 && d >= 7.6) set(x, y, d > 8.8 ? PAL.g : PAL.w);
      if (d <= 4.6) set(x, y, d < 2 ? PAL.R : x + y < cx + cy - 1 ? PAL.W : PAL.w);
    }
  for (const [x, y] of [[cx, 2], [cx, 16], [cx - 6, 9], [cx + 6, 9], [cx, 5], [cx, 13]]) set(x, y, PAL.G);
  return g;
}

function blobGrid(r: number, body: string, light: string, seed: number): (string | null)[][] {
  const size = r * 2 + 1;
  const g = emptyGrid(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const a = Math.atan2(y - r, x - r);
      const rr = r * (0.82 + 0.16 * Math.sin(a * 5 + seed));
      if (Math.hypot(x - r, y - r) <= rr) g[y][x] = x + y < r * 1.4 ? light : body;
    }
  return g;
}

function eyeGrid(r: number, seed: number): (string | null)[][] {
  const g = blobGrid(r, '#2a0a3a', '#4b1466', seed);
  // sclera
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) if ((x * x) / (r * 0.55) ** 2 + (y * y) / (r * 0.36) ** 2 <= 1) g[y + r][x + r] = '#f5e6ff';
  return g;
}

function rotateGrid<T>(g: T[][], k: number): T[][] {
  let out = g;
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) {
    const h = out.length;
    const w = out[0].length;
    out = Array.from({ length: w }, (_, y) => Array.from({ length: h }, (_, x) => out[h - 1 - x][y]));
  }
  return out;
}

const BALLOON_COLORS = ['R', 'b', 'Y', 'e', 'P', 'O'];
const cache = new Map<string, Sprite>();
function cached(key: string, make: () => Sprite): Sprite {
  let s = cache.get(key);
  if (!s) {
    s = make();
    cache.set(key, s);
  }
  return s;
}

/** Sprite for an enemy at a given time. */
export function enemySprite(type: string, seed: number, time: number, rot: number, flipX: boolean): Sprite {
  const f2 = Math.floor(time * 8 + seed) % 2;
  switch (type) {
    case 'bird':
      return cached(`bird${f2}`, () => {
        const one = (f2 ? BIRD_B : BIRD_A).map((r) => r.replace(/#/g, 'k'));
        // a little flock of three
        const g = emptyGrid(15, 8);
        const put = (ox: number, oy: number) => one.forEach((row, y) => [...row].forEach((c, x) => c !== '.' && (g[oy + y][ox + x] = PAL.k)));
        put(5, 0);
        put(0, 3);
        put(10, 5);
        return fromGrid(g);
      });
    case 'balloon': {
      const c = BALLOON_COLORS[seed % BALLOON_COLORS.length];
      return cached(`balloon${c}`, () => sprite(BALLOON, { pal: { x: PAL[c], X: shadeHex(PAL[c], 0.7) } }));
    }
    case 'weather':
      return cached('weather', () => sprite(BALLOON, { pal: { x: PAL.W, X: PAL.w, d: PAL.O, D: PAL.R } }));
    case 'drone':
      return cached(`drone${f2}`, () => sprite(f2 ? DRONE_B : DRONE_A, { pal: { '7': PAL.k, '8': PAL.G, '9': PAL.e } }));
    case 'drone2':
      return cached(`drone2${f2}`, () => sprite(f2 ? DRONE_B : DRONE_A, { pal: { '7': '#6a1a26', '8': PAL.R, '9': PAL.Y } }));
    case 'plane':
      return cached(`plane${flipX}`, () => sprite(PLANE, { flip: flipX }));
    case 'jet':
      return cached(`jet${flipX}`, () => sprite(JET, { flip: flipX }));
    case 'mine': {
      const on = Math.sin(time * 8 + seed) > 0;
      return cached(`mine${on}`, () => sprite(MINE, { pal: { '9': on ? PAL.r : '#5a1010' } }));
    }
    case 'satellite':
      return cached('sat', () => sprite(SATELLITE));
    case 'station':
      return cached('station', () => fromGrid(outlined(stationGrid())));
    case 'meteor':
    case 'asteroid':
    case 'bigrock':
    case 'junk': {
      const k = Math.floor(((rot % (Math.PI * 2)) + Math.PI * 2) / (Math.PI / 2)) % 4;
      const variant = seed % 5;
      return cached(`${type}${variant}:${k}`, () => {
        const r = type === 'bigrock' ? 17 : type === 'asteroid' ? 7 : type === 'meteor' ? 5 : 4;
        const cols: [string, string, string] =
          type === 'meteor' ? [PAL.O, PAL.r, PAL.R] : type === 'junk' ? [PAL.w, PAL.G, PAL.g] : type === 'bigrock' ? ['#9c8470', '#6d5a4a', '#43362c'] : ['#b09a80', '#86705c', '#57483b'];
        let g = rockGrid(variant * 17 + r, r, ...cols);
        if (type === 'junk') {
          // a bolted panel on the junk
          for (let x = r - 2; x <= r + 1; x++) g[r][x] = PAL.b;
          g[r - 1][r - 2] = PAL.W;
        }
        g = rotateGrid(g, k);
        return fromGrid(outlined(g));
      });
    }
    case 'voidling':
      return cached(`void${f2}`, () => {
        const g = blobGrid(7, PAL.V, PAL.v, f2 * 2);
        for (const [x, y, c] of [[6, 6, '#f5e6ff'], [7, 6, '#f5e6ff'], [8, 6, '#f5e6ff'], [7, 7, '#f5e6ff'], [6, 7, '#f5e6ff'], [8, 7, '#f5e6ff'], [7, 6, PAL.P]] as const) g[y][x] = c;
        return fromGrid(outlined(g));
      });
    case 'eye':
      return cached(`eye${f2}`, () => fromGrid(outlined(eyeGrid(16, f2 * 1.5))));
    case 'ghost':
      return shipSprite(GHOST_SKIN);
  }
  return cached('unknown', () => sprite(['RRR', 'R.R', 'RRR']));
}

// ───────────────────────── white hit-flash versions ─────────────────────────

const flashCache = new WeakMap<Sprite, Sprite>();
export function flashOf(s: Sprite): Sprite {
  let f = flashCache.get(s);
  if (!f) {
    f = document.createElement('canvas');
    f.width = s.width;
    f.height = s.height;
    const ctx = f.getContext('2d')!;
    ctx.drawImage(s, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, f.width, f.height);
    flashCache.set(s, f);
  }
  return f;
}

// ───────────────────────── pickups ─────────────────────────

const PICKUPS: Record<string, string[][]> = {
  scrap: [
    ['.YY.', 'YyYd', 'YYYd', '.dd.'],
    ['.Y.', '.y.', '.Y.', '.d.'],
  ],
  fuel: [['.kk...', '.kEEE.', 'EEeeeE', 'EeWWeE', 'EeWeeE', 'EeWWeE', 'EeeeeE', 'EEEEEE']],
  nitro: [['..gg..', '.kkkk.', 'BbbbbB', 'BcWbbB', 'BbcWbB', 'BbbcbB', 'BbWbbB', 'BbbbbB', '.BBBB.']],
  repair: [['WWWWWWW', 'WWWRWWW', 'WWWRWWW', 'WRRRRRW', 'WWWRWWW', 'WWWRWWW', 'wwwwwww']],
  dust: [
    ['...v...', '...v...', '..vPv..', 'vvPWPvv', '..vPv..', '...v...', '...v...'],
    ['.......', '...v...', '..vPv..', '.vPWPv.', '..vPv..', '...v...', '.......'],
  ],
};

export function pickupSprite(kind: string, time: number, t: number): Sprite {
  const frames = PICKUPS[kind];
  const i = frames.length > 1 ? Math.floor(time * 6 + t * 3) % frames.length : 0;
  return cached(`p:${kind}${i}`, () => sprite(frames[i]));
}

// ───────────────────────── artifacts ─────────────────────────

const ARTIFACT_GRIDS: Record<string, string[] | (() => (string | null)[][])> = {
  feather: ['......YY.', '.....YyY.', '....YyY..', '...YyY...', '..YyYd...', '..YYd....', '.Yd......', '.d.......', 'd........'],
  kite: ['....R....', '...RRb...', '..RRRbb..', '.RRRRbbb.', '..YYYbb..', '...YYb...', '....Y....', '.....k...', '....k.k..'],
  probe: ['....k....', '....k....', '..wwwww..', '..wGGGw..', '..wGeGw..', '..wGGGw..', '..wwwww..', '...k.k...', '..k...k..'],
  meteorite: () => rockGrid(5, 4, PAL.O, PAL.r, PAL.R),
  plaque: ['ddddddddd', 'dYyyyyyYd', 'dYdddYYYd', 'dYYYYYYYd', 'dYdddddYd', 'dYYYYYYYd', 'ddddddddd'],
  glove: ['..w.w.w..', '.wWwWwW..', '.wWwWwW.w', '.wWWWWWwW', '.wWWWWWW.', '..wWWWW..', '..GGGGG..', '..GgggG..'],
  moonrock: () => rockGrid(9, 4, PAL.W, PAL.w, PAL.G),
  crystal: ['....c....', '...cWc...', '..cWcbc..', '..cWcbc..', '.cWccbbc.', '.cWcbbbc.', '..cWbbc..', '...cbc...', '....c....'],
  signal: ['.e.....e.', 'e..e.e..e', 'e.e.W.e.e', 'e..e.e..e', '.e..G..e.', '....G....', '...GGG...', '..GGGGG..'],
  map: ['SSSSSSSSS', 'SDDSSSRSR', 'SSSDSSSRS', 'SSSSDDRSR', 'SSSSSSSSS', 'SdSSSdSSS', 'SSSSSSSSS'],
};

export function artifactSprite(id: string): Sprite {
  return cached(`art:${id}`, () => {
    const def = ARTIFACT_GRIDS[id];
    if (!def) return sprite(['.YYY.', 'Y...Y', '...Y.', '..Y..', '.....', '..Y..']);
    return typeof def === 'function' ? fromGrid(outlined(def())) : sprite(def);
  });
}

// ───────────────────────── scenery ─────────────────────────

export function cloudSprite(variant: number, w: number): Sprite {
  return cached(`cloud${variant}:${w}`, () => fromGrid(cloudGrid(variant * 13 + w, w)));
}

export function moonSprite(r: number): Sprite {
  return cached(`moon${r}`, () => {
    const size = r * 2 + 1;
    const g = emptyGrid(size, size);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const dx = x - r;
        const dy = y - r;
        if (dx * dx + dy * dy > r * r) continue;
        // terminator: the lower-right part lies in shadow
        const lit = (dx - r * 0.35) ** 2 + (dy + r * 0.1) ** 2 > r * r * 0.92 ? false : true;
        g[y][x] = lit ? '#d9d6cf' : '#5d6378';
      }
    for (let i = 0; i < 6 + r / 6; i++) {
      const cx = Math.round(r + (Math.sin(i * 7.1) * 0.6) * r);
      const cy = Math.round(r + (Math.cos(i * 3.7) * 0.6) * r);
      const cr = Math.max(1, Math.round(r * (0.06 + ((i * 37) % 10) / 100)));
      for (let y = -cr; y <= cr; y++)
        for (let x = -cr; x <= cr; x++) {
          if (x * x + y * y > cr * cr) continue;
          const v = g[cy + y]?.[cx + x];
          if (v) g[cy + y][cx + x] = v === '#d9d6cf' ? '#b3afa6' : '#4a4f63';
        }
    }
    return fromGrid(g);
  });
}

const TOWER = [
  'g.......',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gggggg..',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gggggg..',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gg......',
  'g.g.....',
  'gg......',
];
/**
 * Launch tower, grows with the Startrampe level:
 * 0 = bare lattice, 1 = taller + warning lamp, 2 = service arm + hazard stripes, 3 = big gantry with antenna.
 */
export function towerSprite(tier = 0): Sprite {
  return cached(`tower${tier}`, () => {
    if (tier === 0) return sprite(TOWER);
    const extra = tier * 8;
    const rows: string[] = [];
    // antenna / lamp on top
    if (tier >= 3) rows.push('...c....', '..ccc...', '...g....');
    rows.push(tier >= 1 ? 'RR......' : 'g.......');
    // lattice body, a bit wider from tier 2 on
    const h = TOWER.length - 1 + extra;
    for (let y = 0; y < h; y++) {
      const brace = y % 13 === 12;
      if (tier >= 2 && (y === 6 || y === 20)) {
        // service arm reaching towards the rocket, yellow/black
        rows.push('ggYkYkYk');
        continue;
      }
      if (brace) rows.push(tier >= 2 ? 'gggggg..' : 'gggggg..');
      else if (tier >= 2) rows.push(y % 2 ? 'gGg.....' : 'g.Gg....');
      else rows.push(y % 2 ? 'gg......' : 'g.g.....');
    }
    return sprite(rows);
  });
}

// ───────────────────────── UI icons ─────────────────────────

export const ICONS: Record<string, string[]> = {
  flame: ['....r.....', '...rr.....', '...rOr....', '..rOOr.r..', '..rOYOrr..', '.rOYyYOr..', '.rOYyyYOr.', '.rOYyyYOr.', '..rOYYOr..', '...rrrr...'],
  fuel: ['.kkk....', '.k.EEEE.', '..EeeeeE', '..EeWWeE', '..EeWeeE', '..EeWWeE', '..EeeeeE', '..EEEEEE'],
  injector: ['.........W', '........w.', '...gggww..', '..gGWGg...', '.gGWGg....', 'gGGGg.....', '.gGg......', '..c.......', '.c.c......'],
  booster: ['.R....R.', 'RRR..RRR', 'WwW..WwW', 'WwW..WwW', 'WwW..WwW', 'WwW..WwW', 'kgk..kgk', '.O....O.', '.Y....Y.'],
  nitro: ['...gg...', '..kkkk..', '.BbbbbB.', '.BbWbbB.', '.BbcWbB.', '.BbbcbB.', '.BbWbbB.', '.BbcbbB.', '.BbbbbB.', '..BBBB..'],
  nitrotank: ['.gg..gg.', 'kkkkkkkk', 'BbbBBbbB', 'BcbBBcbB', 'BWbBBWbB', 'BbbBBbbB', 'BbbBBbbB', 'BBBBBBBB'],
  reserve: ['...R.....', '..RRR....', '..WwW....', '..WcW..e.', '..WwW.eee', '..WwW..e.', '.RWwWR...', '.RkgkR...', '...O.....', '...Y.....'],
  stage: ['..R..', '.RRR.', '.WcW.', '.WWW.', '.kgk.', '.....', '.www.', '.WWW.', 'RWWWR', 'RkgkR'],
  quantum: ['..v...v..', '.v.v.v.v.', 'v...v...v', '.v.vWv.v.', '..vWPWv..', '.v.vWv.v.', 'v...v...v', '.v.v.v.v.', '..v...v..'],
  armor: ['gggggggggg', 'gWwwwwwwwg', 'gwGwwwwGwg', 'gwwwwwwwwg', 'gwwwwwwwwg', 'gwwwwwwwwg', 'gwGwwwwGwg', 'gwwwwwwwwg', 'gggggggggg'],
  wing: ['W.........', 'Ww........', 'wWw.......', 'wwWw......', 'wwwWw.....', 'wwwwWww...', 'wwwwwwWww.', 'gggggggggg'],
  plates: ['..GGGGGG', '..wwwwww', '.GGGGGG.', '.wwwwww.', 'GGGGGG..', 'wwwwww..', 'gggggg..'],
  shield: ['BBBBBBBBB', 'BcccbbbbB', 'BcWcbbbbB', 'BccbbbbbB', 'BbbbbbbbB', '.BbbbbbB.', '.BbbbbbB.', '..BbbbB..', '...BbB...', '....B....'],
  spike: ['....W....', '....W....', '...WwW...', '...wWw...', '..wwGww..', '..wGGGw..', '.wGGGGGw.', '.GGgggGG.', '.ggggggg.'],
  spring: ['WWWWWWWW', '..gggg..', '.g....g.', '..gggg..', '.g....g.', '..gggg..', '.g....g.', '..gggg..', 'kkkkkkkk'],
  bullet: ['..Y..', '.YyY.', '.YyY.', '.YYY.', '.ddd.', '.ddd.', '.ddd.', '.DDD.'],
  bolt: ['....YY', '...YY.', '..YY..', '.YYYYY', '...YY.', '..YY..', '.YY...', 'YY....'],
  barrels: ['.k..k..k.', '.G..G..G.', '.G..G..G.', '.G..G..G.', '.G..G..G.', 'GGGGGGGGG', 'GwwwwwwwG', 'GGGGGGGGG'],
  crosshair: ['....R....', '..RRRRR..', '.R..R..R.', '.R.....R.', 'RRR.R.RRR', '.R.....R.', '.R..R..R.', '..RRRRR..', '....R....'],
  shock: ['..ccccc..', '.c.....c.', 'c..bbb..c', 'c.b...b.c', 'c.b.W.b.c', 'c.b...b.c', 'c..bbb..c', '.c.....c.', '..ccccc..'],
  missile: ['..R..', '.RRR.', '.WWW.', '.WwW.', '.WwW.', '.WwW.', 'RWwWR', 'R.k.R', '..O..', '..Y..'],
  drone: ['www...www', '.k.....k.', '.kkkkkkk.', '..GGGGG..', '.GGbcbGG.', '..GGGGG..', '...k.k...'],
  laser: ['...P...', '..PWP..', '...W...', '..PWP..', '...W...', '..PWP..', '.ggGgg.', 'gGGGGGg', 'gkkkkkg'],
  tower: ['G.......', 'GG......', 'G.G.....', 'GG...R..', 'G.G.RRR.', 'GG..WWW.', 'G.G.WcW.', 'GG..WWW.', 'gggggggg'],
  thruster: ['..c.....c..', '.cc.....cc.', 'ccccccccccc', '.cc.....cc.', '..c.....c..'],
  magnet: ['WW...WW', 'RR...RR', 'RR...RR', 'RR...RR', 'RR...RR', 'RRR.RRR', '.RRRRR.', '..RRR..'],
  coins: ['..YYYY..', '.YyyyyY.', '.dYYYYd.', '.YyyyyY.', '.dYYYYd.', '.YyyyyY.', '.dddddd.'],
  chain: ['.GG..GG..GG.', 'G..GG..GG..G', 'G..GG..GG..G', '.GG..GG..GG.'],
  scoop: ['v.......v', '.........', 'GGGGGGGGG', '.GwwwwwG.', '..GwwwG..', '...GwG...', '....G....', '....P....'],
  radar: ['..EEEEE..', '.EkkkkkE.', 'EkkkkkeeE', 'EkkkkeekE', 'EkkkWkkkE', 'EkkkkkkkE', 'EkkekkkkE', '.EkkkkkE.', '..EEEEE..'],
  clover: ['..EE.EE..', '.EeeEeeE.', '.EeeeeeE.', '..EeeeE..', '.EeeeeeE.', '.EeeEeeE.', '..EE.EE..', '....E....', '...E.....'],
  // currencies & UI
  credit: ['..YYYY..', '.YyyyyY.', 'YyYddYYd', 'YyYdYYYd', 'YyYdYYYd', 'YyYddYYd', '.YYYYYd.', '..dddd..'],
  dust: ['...v...', '...v...', '..vPv..', 'vvPWPvv', '..vPv..', '...v...', '...v...'],
  wrench: ['.G.G.....', '.G.G.....', '.GGG.....', '..G......', '..GG.....', '...GG....', '....GG...', '.....GG..', '......GG.'],
  capsule: ['..RRRR..', '.RrrrrR.', 'RrWrrrrR', 'RrrrrrrR', 'kkkkkkkk', 'WwwwwwwW', 'WwwwwwwW', '.WwwwwW.', '..WWWW..'],
  brush: ['......kk', '.....kGk', '....kGk.', '...kGk..', '..ddk...', '.dPd....', 'PPd.....', 'PP......'],
  trophy: ['.YYYYYYY.', 'Y.YyyYY.Y', 'Y.YyYYd.Y', '.YYYYYdY.', '...YYd...', '....d....', '....d....', '..ddddd..', '..DDDDD..'],
  bars: ['.......E', '.......E', '....b..E', '....b..E', '.R..b..E', '.R..b..E', 'kkkkkkkk'],
  lock: ['..GGG..', '.G...G.', '.G...G.', 'YYYYYYY', 'YyykyyY', 'YyykyyY', 'YYYYYYY'],
  check: ['......E', '.....EE', 'E...EE.', 'EE.EE..', '.EEE...', '..E....'],
  skull: ['.wwwww.', 'wWWWWWw', 'WkkWkkW', 'WkkWkkW', 'WWWkWWW', '.WWWWW.', '.W.W.W.'],
  flag: ['Rk.....', 'RRRk...', 'RRRRRk.', 'RRRk...', 'Rk.....', 'k......', 'k......', 'k......'],
  star: ['...Y...', '...Y...', 'YYYyYYY', '.YyyyY.', '..YyY..', '.YY.YY.', 'Y.....Y'],
  question: ['.www.', 'w...w', '....w', '...w.', '..w..', '.....', '..w..'],
  speaker: ['...g....', '..gg..c.', 'ggGg.c..', 'gGGg.c.c', 'ggGg.c..', '..gg..c.', '...g....'],
};

/** Stat → icon used for modules. */
export const STAT_ICON: Record<string, string> = {
  thrust: 'flame', fuel: 'fuel', hp: 'armor', damage: 'bullet', fireRate: 'bolt', credits: 'coins', drag: 'wing',
  magnet: 'magnet', luck: 'clover', crit: 'crosshair', shield: 'shield', handling: 'thruster',
};

export function iconSprite(key: string): Sprite {
  return cached(`icon:${key}`, () => sprite(ICONS[key] ?? ICONS.question));
}

// Medal = ribbon + disc in the tier colour + category glyph.
const CAT_GLYPH: Record<string, string[]> = {
  height: ['..#..', '.###.', '#.#.#', '..#..', '..#..'],
  combat: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  economy: ['.####', '#.#..', '.###.', '..#.#', '####.'],
  collect: ['.###.', '##.##', '#####', '.###.', '..#..'],
  skill: ['..#..', '.###.', '#####', '.#.#.', '#...#'],
  secret: ['.###.', '#...#', '..##.', '.....', '..#..'],
};

export function medalSprite(tierColor: string, category: string, locked: boolean): Sprite {
  return cached(`medal:${tierColor}:${category}:${locked}`, () => {
    const w = 13;
    const h = 17;
    const g = emptyGrid(w, h);
    const ribA = locked ? PAL.g : PAL.R;
    const ribB = locked ? PAL.k : PAL.B;
    for (let y = 0; y < 5; y++)
      for (let x = 3; x < 10; x++) g[y][x] = x < 5 || x > 7 ? ribA : ribB;
    const base = locked ? '#46434f' : tierColor;
    const shade = shadeHex(base, 0.62);
    const light = shadeHex(base, 1.3);
    const cx = 6;
    const cy = 10;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= 6.2) g[y][x] = d > 5.2 ? shade : x + y < cx + cy - 4 ? light : base;
      }
    const glyph = locked ? CAT_GLYPH.secret : CAT_GLYPH[category] ?? CAT_GLYPH.skill;
    glyph.forEach((row, y) => [...row].forEach((c, x) => c === '#' && (g[cy - 2 + y][cx - 2 + x] = locked ? '#2b2838' : shade)));
    return fromGrid(outlined(g));
  });
}

// ───────────────────────── DOM helpers ─────────────────────────

const urlCache = new WeakMap<Sprite, string>();
export function spriteUrl(s: Sprite): string {
  let u = urlCache.get(s);
  if (!u) {
    u = s.toDataURL();
    urlCache.set(s, u);
  }
  return u;
}

/** An <img> showing a sprite at an integer pixel scale. */
export function img(s: Sprite, scale = 3, cls = ''): string {
  return `<img class="px ${cls}" src="${spriteUrl(s)}" width="${s.width * scale}" height="${s.height * scale}" alt="">`;
}

export function icon(key: string, scale = 3, cls = ''): string {
  return img(iconSprite(key), scale, cls);
}
