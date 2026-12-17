// One flight: launch minigame → climb → (power gone & falling | destroyed) → result.

import type { SaveData } from '../save';
import type { Stats } from '../stats';
import { LAYERS, LAYER_START, layerIndexAt, physicsAt, unitsToMeters } from '../data/layers';
import { ARTIFACTS, ARTIFACT_BY_ID } from '../data/artifacts';
import { TRAIL_BY_ID } from '../data/modules';
import { ENEMIES } from './enemies';
import type { FlightInput } from './input';
import { seededRandom } from '../dmath';
import type { Bullet, Enemy, Floater, Missile, Particle, Pickup, PickupKind, RunResult } from './types';
import { chance, clamp, fmt, fmtAlt, pick, rand, random, useRandom, weighted } from '../util';
import * as dm from '../dmath';

export const FIELD_W = 720;
export const HALF_W = FIELD_W / 2;
export const VIEW_H = 1020;
/** Ship sits this fraction from the top of the view. */
export const SHIP_SCREEN = 0.7;
export const DRAG_K = 0.022;
/** Displayed km/h per world unit per second (display only). */
export const KMH_PER_UNIT = 25;

/** Top speed (u/s) the main engine can hold in the first layer: thrust vs gravity vs drag. */
export function terminalSpeed(s: Stats): number {
  const g = LAYERS[0].gravity;
  const rho = LAYERS[0].density;
  return Math.sqrt(Math.max(0, s.thrust - g) / (DRAG_K * rho * s.drag));
}
const SHIP_R = 15;
export const PERFECT_CENTER = 0.8;
const CHARGE_DELAY = 1.1;

export type Phase = 'countdown' | 'flight' | 'ending' | 'done';

/** World-unit Y where the last layer (the edge of the map) begins. Past it lies the endless mode. */
export const EDGE_Y = LAYER_START[LAYERS.length - 1];
/** Endless mode gets harder every sector (world units past the edge). */
export const SECTOR = 1500;
/** Displayed meters per world unit past the edge (endless distance). */
export const ENDLESS_M_PER_UNIT = 100;
/** What happens when a flight reaches the edge: ask the player, go endless right away, or land. */
export type EdgeChoice = 'ask' | 'endless' | 'land';

export interface Banner {
  title: string;
  sub: string;
  t: number;
  color: string;
}

export interface Shock {
  x: number;
  y: number;
  r: number;
  max: number;
  t: number;
}

export class Run {
  phase: Phase = 'countdown';
  time = 0;
  phaseT = 0;
  charge = 0;
  launchQuality = 0;
  perfect = false;
  perfectT = 0;
  paused = false;
  /** Reached the edge and waiting for the player: endless or land? The world is frozen meanwhile. */
  edgePrompt = false;
  edgePromptT = 0;
  edgeDecided = false;
  /** Flying on past the edge in endless mode. */
  endless = false;
  sector = 0;

  ship = {
    x: 0, y: 0, vx: 0, vy: 0, hp: 0, maxHp: 0, shield: 0, maxShield: 0, shieldDelay: 0,
    fuel: 0, maxFuel: 0, stage: 1, boosterT: 0, invuln: 0, thrusting: false, dead: false, tilt: 0,
    nitro: 0, maxNitro: 0, nitroOn: false, reserveLeft: 0, reserveT: 0, shockLeft: 0,
  };
  wingman = { on: false, x: 0, y: 0, a: 0, fireT: 0 };

  enemies: Enemy[] = [];
  bullets: Bullet[] = [];
  missiles: Missile[] = [];
  pickups: Pickup[] = [];
  particles: Particle[] = [];
  floaters: Floater[] = [];
  shocks: Shock[] = [];
  /** Dropped booster shells / stages, purely visual. */
  debris: Array<{ x: number; y: number; vx: number; vy: number; life: number; kind: 'booster' | 'stage' }> = [];
  banner: Banner | null = null;
  laserTarget: Enemy | null = null;
  shake = 0;
  weaponsOn = true;
  /** Sound/feedback events, drained by the game loop each frame. */
  events: string[] = [];

  // combo
  combo = 0;
  comboT = 0;
  bestCombo = 0;

  // tracking
  maxY = 0;
  /** Fastest climb this flight (u/s). */
  topSpeed = 0;
  maxLayer = 0;
  newLayers: number[] = [];
  creditsAlt = 0;
  creditsKills = 0;
  creditsPickups = 0;
  stardust = 0;
  kills = 0;
  killsByType: Record<string, number> = {};
  bossKills = 0;
  rings = 0;
  fuelPickups = 0;
  scrapPickups = 0;
  damageTaken = 0;
  fuelAtClouds = -1;
  nitroTime = 0;
  shotsFired = 0;
  wiggles = 0;
  cutTime = 0;
  shockKills = 0;
  bounces = 0;
  reserveUsed = 0;
  artifactsFound: string[] = [];
  ghostKilled = false;
  ghostSpawned = false;
  endT = 0;
  fallT = 0;
  /** Nitro only fires after Space was released once since launch (launch press must not burn nitro). */
  private nitroArmed = false;
  /** Launch catapult in progress: linear slow-down from a high start speed to the normal launch speed. */
  private skip: { to: number; t: number; dur: number; vs: number; v0: number; boosterT: number; perfectT: number } | null = null;
  /** Altitude covered by the catapult this run (world units). */
  skipped = 0;
  /** Credits grabbed in passing during the catapult. */
  flyby = 0;

  private spawnY = 200;
  private fireT = 0;
  private missileT = 1;
  private lastDir = 0;
  trailColors: string[] = [];
  private seed = 1;
  /** This flight's own random generator: same seed + same inputs = same flight (server replay). */
  private rng: () => number;

  /** Run `f` with this flight's random generator as the game's random source. */
  private withRng<T>(f: () => T): T {
    const prev = useRandom(this.rng);
    try {
      return f();
    } finally {
      useRandom(prev);
    }
  }

  constructor(
    public save: SaveData,
    public stats: Stats,
    public edgeChoice: EdgeChoice = 'endless',
    seed: string = String(Math.random()),
  ) {
    this.rng = seededRandom(seed);
    this.withRng(() => this.init());
  }

  private init() {
    const sh = this.ship;
    const stats = this.stats;
    const save = this.save;
    sh.maxHp = sh.hp = stats.hp;
    sh.maxShield = sh.shield = stats.shield;
    sh.maxFuel = sh.fuel = stats.fuel;
    sh.maxNitro = sh.nitro = stats.nitroFuel;
    sh.reserveLeft = stats.reserveCharges;
    sh.shockLeft = stats.shockCharges;
    this.wingman.on = stats.wingmanDmg > 0;
    this.trailColors = (TRAIL_BY_ID[save.trail] ?? TRAIL_BY_ID['t_fire']).colors;
    this.spawnAhead();
  }

  get camTop(): number {
    return this.ship.y + VIEW_H * SHIP_SCREEN;
  }
  get camBottom(): number {
    return this.camTop - VIEW_H;
  }
  get meters(): number {
    return unitsToMeters(this.ship.y);
  }
  get layer(): number {
    return layerIndexAt(this.ship.y);
  }
  get credits(): number {
    return this.creditsAlt + this.creditsKills + this.creditsPickups;
  }
  get skipping(): boolean {
    return this.skip !== null;
  }
  /** Expected catapult height for a launch quality q (0..1), world units. */
  skipFor(q: number, perfect: boolean): number {
    const quality = clamp(1 - Math.abs(q - PERFECT_CENTER) / PERFECT_CENTER, 0, 1);
    const y = Math.min(this.save.stats.bestAlt, EDGE_Y) * this.stats.launchSkip * (0.4 + 0.6 * quality) * (perfect ? 1.15 : 1);
    // the catapult never carries you past the edge: that choice is yours
    return Math.min(y, EDGE_Y - 400);
  }
  /** World units flown past the edge (endless score). */
  get endlessDepth(): number {
    return Math.max(0, this.maxY - EDGE_Y);
  }
  get endlessMeters(): number {
    return this.endless ? this.endlessDepth * ENDLESS_M_PER_UNIT : 0;
  }
  get comboMul(): number {
    return 1 + 0.05 * Math.min(Math.max(0, this.combo - 1), this.stats.comboMax);
  }

  // ───────────────────────── update ─────────────────────────

  update(dt: number, input: FlightInput) {
    if (this.paused || this.phase === 'done') return;
    this.withRng(() => this.step(dt, input));
  }

  private step(dt: number, input: FlightInput) {
    if (this.edgePrompt) {
      this.edgePromptT += dt;
      if (this.edgePromptT > 0.6) {
        if (input.wasPressed('Space', 'KeyW', 'ArrowUp')) this.chooseEndless();
        else if (input.wasPressed('Enter', 'KeyQ')) this.land();
      }
      this.updateFx(dt * 0.15);
      return;
    }
    this.time += dt;
    this.phaseT += dt;
    if (this.phase === 'countdown') this.updateCountdown(dt, input);
    else this.updateFlight(dt, input);
    this.updateWingmanPos(dt);
    this.updateFx(dt);
  }

  /** The world already moves while you wait – time your launch with the patterns. */
  private updateCountdown(dt: number, input: FlightInput) {
    this.updateEnemies(dt);
    this.updatePickups(dt);
    const go = input.wasPressed('Space', 'Enter', 'KeyW', 'ArrowUp') || input.clicked;
    // a press before the needle runs starts it right away instead of being swallowed
    if (go && this.phaseT < CHARGE_DELAY) this.phaseT = CHARGE_DELAY;
    const t = this.phaseT - CHARGE_DELAY;
    if (t <= 0) {
      this.charge = 0;
      return;
    }
    // the needle swings back and forth until you press – no auto launch
    const x = (t * this.stats.needleSpeed) % 2;
    this.charge = x < 1 ? x : 2 - x;
    if (input.wasPressed('Space', 'Enter', 'KeyW', 'ArrowUp') || input.clicked) this.launch(this.charge);
  }

  private launch(q: number) {
    const s = this.stats;
    const dist = Math.abs(q - PERFECT_CENTER);
    this.launchQuality = q;
    this.perfect = dist <= s.perfectWindow;
    const quality = clamp(1 - dist / PERFECT_CENTER, 0, 1);
    let v0 = (32 + s.launchSpeed) * (0.55 + 0.45 * quality);
    if (this.perfect) {
      v0 *= 1.25;
      this.perfectT = 1.5;
      this.showBanner('PERFEKTER START', '+25% Startschub', '#ffd54a');
    }
    const skipY = this.skipFor(q, this.perfect);
    if (skipY > 120) {
      // catapult: fly a straight line over the early layers, then hand over at normal launch speed
      const dur = clamp(0.9 + 0.5 * dm.log10(1 + skipY / 100), 1, 2.6);
      const T = clamp(Math.min(dur, (2 * skipY) / (2.5 * v0)), 0.4, dur);
      this.skip = { to: skipY, t: 0, dur: T, vs: (2 * skipY) / T - v0, v0, boosterT: s.boosterTime, perfectT: this.perfectT };
      this.perfectT = 0;
      this.skipped = skipY;
      if (!this.perfect) this.showBanner('KATAPULT!', `${fmtAlt(unitsToMeters(skipY))} Vorsprung`, '#7fe7ff');
      this.events.push('stage');
    } else {
      this.ship.vy = v0;
      this.ship.boosterT = s.boosterTime;
    }
    this.phase = 'flight';
    this.phaseT = 0;
    this.shake = 6;
    this.events.push(this.perfect ? 'perfect' : 'launch');
    for (let i = 0; i < 40; i++) {
      this.particles.push({
        x: rand(-70, 70), y: rand(-5, 10), vx: rand(-200, 200), vy: rand(0, 70), life: rand(0.6, 1.4), max: 1.4,
        size: rand(3, 6), color: pick(['#c8ccd6', '#a7adbb', '#e9ecf2']), grow: 4,
      });
    }
  }

  private updateFlight(dt: number, input: FlightInput) {
    const s = this.stats;
    const sh = this.ship;
    const ph = physicsAt(sh.y);
    const alive = !sh.dead;

    if (this.skip) {
      this.updateCatapult(dt, input);
      return;
    }

    // ── steering
    let dir = 0;
    if (alive) {
      dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (input.pointerDown && dir === 0) dir = clamp((input.pointerX - sh.x) / 50, -1, 1);
    }
    const sign = Math.sign(Math.round(dir * 10));
    if (sign !== 0) {
      if (this.lastDir !== 0 && sign !== this.lastDir) this.wiggles++;
      this.lastDir = sign;
    }
    const maxSide = 260 * Math.sqrt(s.handling);
    const accel = 1100 * s.handling;
    sh.vx += clamp(dir * maxSide - sh.vx, -accel * dt, accel * dt);
    sh.x += sh.vx * dt;
    if (sh.x < -HALF_W + 20) {
      sh.x = -HALF_W + 20;
      sh.vx = Math.abs(sh.vx) * 0.3;
    } else if (sh.x > HALF_W - 20) {
      sh.x = HALF_W - 20;
      sh.vx = -Math.abs(sh.vx) * 0.3;
    }
    sh.tilt = clamp(sh.vx / 260, -1, 1);

    // ── toggles & abilities
    if (input.wasPressed('KeyF')) {
      this.weaponsOn = !this.weaponsOn;
      this.addFloater(sh.x, sh.y + 50, this.weaponsOn ? 'WAFFEN AN' : 'WAFFEN AUS', '#ffffff');
    }
    if (alive && input.wasPressed('KeyW', 'ArrowUp') && sh.reserveLeft > 0 && sh.reserveT <= 0) {
      sh.reserveLeft--;
      sh.reserveT = s.reserveDur;
      this.reserveUsed++;
      this.events.push('stage');
      if (sh.vy < 0) sh.vy *= 0.5; // the kick also catches a fall
      this.addFloater(sh.x, sh.y - 30, s.reserveRam ? 'RAMMSCHUB!' : 'RESERVE!', '#ffd54a');
    }
    if (alive && input.wasPressed('KeyE') && sh.shockLeft > 0) this.shockwave();

    // ── engine
    const cut = alive && input.cut && sh.vy > -10;
    if (cut && sh.fuel > 0) this.cutTime += dt;
    let thrust = 0;
    sh.thrusting = false;
    if (alive && sh.fuel > 0 && !cut) {
      thrust = s.thrust * (sh.stage === 2 ? s.stage2Thrust : 1);
      sh.fuel -= dt * s.burnRate;
      sh.thrusting = true;
      if (sh.fuel <= 0) {
        sh.fuel = 0;
        if (sh.stage === 1 && s.stage2Fuel > 0) {
          sh.stage = 2;
          sh.fuel = sh.maxFuel = s.stage2Fuel;
          this.showBanner('ZWEITE STUFE', 'Zündung!', '#7fe7ff');
          this.events.push('stage');
          this.debris.push({ x: sh.x, y: sh.y - 30, vx: rand(-30, 30), vy: sh.vy * 0.5, life: 3, kind: 'stage' });
          this.shake = 5;
        }
      }
    }
    if (!input.boost) this.nitroArmed = true;
    sh.nitroOn = alive && this.nitroArmed && input.boost && sh.nitro > 0;
    if (sh.nitroOn) {
      thrust += s.thrust * s.nitroPower;
      sh.nitro = Math.max(0, sh.nitro - dt);
      this.nitroTime += dt;
    }
    if (alive && sh.reserveT > 0) {
      thrust += s.thrust * s.reservePower;
      sh.reserveT -= dt;
    }
    if (alive && sh.boosterT > 0) {
      thrust += s.boosterThrust;
      sh.boosterT -= dt;
      if (sh.boosterT <= 0) {
        this.debris.push({ x: sh.x - 14, y: sh.y - 5, vx: -70, vy: sh.vy * 0.6, life: 3, kind: 'booster' });
        this.debris.push({ x: sh.x + 14, y: sh.y - 5, vx: 70, vy: sh.vy * 0.6, life: 3, kind: 'booster' });
      }
    }
    if (alive && this.perfectT > 0) {
      thrust += s.thrust * 0.25;
      this.perfectT -= dt;
    }

    let ay = thrust - ph.gravity;
    ay -= DRAG_K * ph.density * s.drag * sh.vy * Math.abs(sh.vy);
    sh.vy += ay * dt;
    sh.y += sh.vy * dt;
    if (sh.y < 0) {
      sh.y = 0;
      if (sh.vy < 0) sh.vy = 0;
    }

    if (thrust > 0 && alive) this.emitExhaust(sh.nitroOn || sh.reserveT > 0, sh.boosterT > 0);

    this.trackProgress(1);
    if (sh.vy > this.topSpeed) this.topSpeed = sh.vy;
    if (!this.edgeDecided && sh.y >= EDGE_Y && alive && this.phase === 'flight') {
      if (this.edgeChoice === 'endless') this.chooseEndless();
      else if (this.edgeChoice === 'land') this.land();
      else {
        this.edgePrompt = true;
        this.edgePromptT = 0;
        this.events.push('layer');
        return;
      }
    }
    if (this.endless) {
      const sec = Math.floor(this.endlessDepth / SECTOR);
      if (sec > this.sector) {
        this.sector = sec;
        this.showBanner(`SEKTOR ${sec + 1}`, 'Es wird härter …', '#ff00ff');
        this.events.push('layer');
      }
    }

    // ── shield, invulnerability, combo
    if (sh.maxShield > 0) {
      sh.shieldDelay -= dt;
      if (sh.shieldDelay <= 0) sh.shield = Math.min(sh.maxShield, sh.shield + s.shieldRegen * dt);
    }
    if (sh.invuln > 0) sh.invuln -= dt;
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }

    this.spawnAhead();
    this.updateEnemies(dt);
    if (alive) this.updateWeapons(dt);
    this.updateProjectiles(dt);
    this.updatePickups(dt);
    if (alive) this.collideShip();

    // ── end conditions: give a short grace period if abilities are still available
    if (this.phase === 'flight') {
      const powered = sh.fuel > 0 || sh.boosterT > 0 || sh.reserveT > 0 || sh.nitroOn;
      if (!powered && sh.vy < 0) this.fallT += dt;
      else this.fallT = 0;
      const canAct = sh.nitro > 0.05 || sh.reserveLeft > 0;
      if (sh.dead || this.fallT > (canAct ? 1.6 : 0.01) || (sh.y <= 0 && this.phaseT > 1 && sh.vy <= 0 && !powered)) {
        this.phase = 'ending';
        this.endT = sh.dead ? 2.2 : 2.0;
        if (!sh.dead) this.showBanner('ANTRIEB AUS', `Höhepunkt ${fmt(unitsToMeters(this.maxY))} m`, '#ffffff');
      } else if (this.fallT > 0 && canAct && this.fallT < dt * 1.5) {
        this.addFloater(sh.x, sh.y + 60, sh.reserveLeft > 0 ? 'W: RESERVE ZÜNDEN!' : 'LEERTASTE: NITRO!', '#ffd54a');
      }
    } else if (this.phase === 'ending') {
      this.endT -= dt;
      if (this.endT <= 0) this.phase = 'done';
    }
  }

  /** Altitude credits + layer entries. Catapult flight pays a quarter. */
  private trackProgress(mul: number) {
    const sh = this.ship;
    if (sh.y <= this.maxY) return;
    const li = layerIndexAt(sh.y);
    this.creditsAlt += (sh.y - this.maxY) * LAYERS[li].creditPerUnit * this.stats.creditMul * mul;
    this.maxY = sh.y;
    if (li > this.maxLayer) {
      for (let k = this.maxLayer + 1; k <= li; k++) this.enterLayer(k);
      this.maxLayer = li;
    }
  }

  private updateCatapult(dt: number, input: FlightInput) {
    const sh = this.ship;
    const k = this.skip!;
    // a little steering so it does not feel like a cutscene
    let dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (input.pointerDown && dir === 0) dir = clamp((input.pointerX - sh.x) / 50, -1, 1);
    sh.vx += clamp(dir * 200 - sh.vx, -900 * dt, 900 * dt);
    sh.x = clamp(sh.x + sh.vx * dt, -HALF_W + 20, HALF_W - 20);
    sh.tilt = clamp(sh.vx / 260, -1, 1);
    if (!input.boost) this.nitroArmed = true;

    k.t = Math.min(k.dur, k.t + dt);
    const y = k.vs * k.t + ((k.v0 - k.vs) * k.t * k.t) / (2 * k.dur);
    sh.vy = k.vs + ((k.v0 - k.vs) * k.t) / k.dur;
    sh.y = Math.min(k.to, y);
    sh.invuln = Math.max(sh.invuln, 0.4);
    this.emitExhaust(true, true);
    this.trackProgress(0.25);
    this.spawnAhead();
    this.updateEnemies(dt);
    // flyby: everything within magnet reach gets sucked in as we race past
    const reach = this.stats.magnet * 1.3 + 20;
    const before = this.creditsPickups;
    for (const p of this.pickups) {
      if (p.taken || (p.kind !== 'scrap' && p.kind !== 'dust')) continue;
      if (p.y < sh.y + 60 && Math.abs(p.x - sh.x) < reach) {
        p.taken = true;
        this.collect(p);
        this.particles.push({ x: p.x, y: p.y, vx: (sh.x - p.x) * 4, vy: sh.vy * 0.9, life: 0.25, max: 0.25, size: 2, color: p.kind === 'dust' ? '#b07ae6' : '#ffd54a', grow: 0 });
      }
    }
    this.flyby += this.creditsPickups - before;
    this.updatePickups(dt);
    if (k.t >= k.dur) {
      sh.y = k.to;
      sh.vy = k.v0;
      sh.boosterT = k.boosterT;
      this.perfectT = k.perfectT;
      this.skip = null;
      this.phaseT = 0;
      if (this.flyby > 0) this.addFloater(sh.x, sh.y + 50, `+${fmt(this.flyby)} IM VORBEIFLUG`, '#ffd54a');
    }
  }

  /** Fly on past the edge: a full tank as reward, then it only gets harder. */
  chooseEndless() {
    this.withRng(() => this.goEndless());
  }

  private goEndless() {
    const sh = this.ship;
    this.edgePrompt = false;
    this.edgeDecided = true;
    this.endless = true;
    sh.fuel = sh.maxFuel;
    if (sh.vy < 60) sh.vy = 60;
    sh.invuln = Math.max(sh.invuln, 1.5);
    this.fallT = 0;
    this.showBanner('ENDLOS-MODUS', 'Tank voll · wie weit kommst du?', '#ff00ff');
    this.events.push('stage');
  }

  /** End the flight at the edge of the map. */
  land() {
    this.withRng(() => this.landNow());
  }

  private landNow() {
    this.edgePrompt = false;
    this.edgeDecided = true;
    if (this.phase !== 'flight') return;
    this.phase = 'ending';
    this.endT = 2;
    this.showBanner('RAND ERREICHT', 'Flug beendet', '#ffd54a');
  }

  private enterLayer(i: number) {
    const L = LAYERS[i];
    const first = !this.save.layersReached[i];
    if (first) this.newLayers.push(i);
    this.events.push('layer');
    if (i >= 1 && this.fuelAtClouds < 0) this.fuelAtClouds = this.ship.stage === 1 ? this.ship.fuel / this.ship.maxFuel : 0;
    if (this.skip && !first) return;
    this.showBanner(L.name.toUpperCase(), first ? 'NEUE SCHICHT ENTDECKT' : `Schicht ${i + 1}`, first ? '#ffd54a' : '#bfe6ff');
  }

  showBanner(title: string, sub: string, color: string) {
    this.banner = { title, sub, t: 2.4, color };
  }

  // ───────────────────────── abilities ─────────────────────────

  private shockwave() {
    const sh = this.ship;
    const s = this.stats;
    sh.shockLeft--;
    this.shocks.push({ x: sh.x, y: sh.y, r: 0, max: s.shockRadius, t: 0 });
    this.events.push('bigboom');
    this.shake = 10;
    sh.vy += 30;
    const r2 = s.shockRadius * s.shockRadius;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (dm.sq(e.x - sh.x) + dm.sq(e.y - sh.y) > dm.sq(s.shockRadius + e.r)) continue;
      if (e.big) this.damageEnemy(e, e.maxHp * s.shockBig, false);
      else {
        this.killEnemy(e, true);
        this.shockKills++;
      }
    }
    for (const b of this.bullets) if (b.enemy && dm.sq(b.x - sh.x) + dm.sq(b.y - sh.y) < r2) b.life = 0;
  }

  // ───────────────────────── spawning ─────────────────────────

  private spawnAhead() {
    const top = this.ship.y + VIEW_H * 1.1;
    while (this.spawnY < top) {
      const li = layerIndexAt(this.spawnY);
      const L = LAYERS[li];
      const sec = this.endless && this.spawnY >= EDGE_Y ? Math.floor((this.spawnY - EDGE_Y) / SECTOR) : 0;
      const step = ((100 / L.spawnRate) * rand(0.4, 1.6)) / (1 + 0.12 * sec);
      this.spawnY += step;
      const y = this.spawnY;
      const luck = this.stats.luck;
      const rx = () => rand(-HALF_W + 40, HALF_W - 40);

      // catapult corridor: no enemies, only the loot you would have found – grab it in passing
      if (this.skip && y < this.skip.to - 200) {
        if (chance(0.3)) this.spawnScrap(li, rx(), y + rand(-30, 30));
        if (chance(0.025 * luck * (1 + li * 0.15))) this.addPickup('dust', rx(), y, 1 + Math.floor(li / 3));
        continue;
      }

      const type = weighted(L.spawns, (sp) => sp[1])[0];
      this.spawnEnemy(type, li, y);
      if (chance(0.15 + li * 0.02)) this.spawnEnemy(type, li, y + rand(20, 60));

      if (chance(0.22)) this.spawnScrap(li, rx(), y + rand(-30, 30));
      if (chance(0.06)) this.addPickup('fuel', rx(), y + rand(0, 40), 1);
      if (this.stats.nitroFuel > 0 && chance(0.045)) this.addPickup('nitro', rx(), y + rand(0, 40), 1);
      if (chance(0.025 * luck * (1 + li * 0.15))) this.addPickup('dust', rx(), y, 1 + Math.floor(li / 3));
      if (chance(0.03 * luck)) {
        const ring = this.addPickup('ring', rand(-HALF_W + 80, HALF_W - 80), y + rand(0, 50), 1);
        if (chance(0.5)) ring.vx = (chance(0.5) ? -1 : 1) * rand(40, 100);
      }
      if (chance(0.006)) this.addPickup('repair', rx(), y, 1);

      for (const a of ARTIFACTS) {
        if (this.save.artifacts[a.id] || this.artifactsFound.includes(a.id)) continue;
        if (li < a.layer || li > a.layer + 1) continue;
        if (this.pickups.some((p) => p.kind === 'artifact' && p.id === a.id)) continue;
        if (chance(a.chance * (step / 100) * luck)) {
          const p = this.addPickup('artifact', rand(-HALF_W + 60, HALF_W - 60), y, 1);
          p.id = a.id;
        }
      }

      if (li >= 4 && !this.ghostSpawned && !this.save.flags['ghost'] && chance(0.0025 * luck)) {
        this.ghostSpawned = true;
        this.spawnEnemy('ghost', li, y);
      }
    }
  }

  private spawnEnemy(type: string, li: number, y: number) {
    const d = ENEMIES[type];
    if (!d) return;
    const sec = this.endless && y >= EDGE_Y ? Math.floor((y - EDGE_Y) / SECTOR) : 0;
    const hpMul = dm.pow(1.55, li) * dm.pow(1.22, sec);
    let x = rand(-HALF_W + d.r, HALF_W - d.r);
    let vx = rand(d.speed[0], d.speed[1]);
    if (d.behaviour === 'drift' || d.behaviour === 'orbit' || d.behaviour === 'ghost') {
      const side = chance(0.5) ? -1 : 1;
      x = side * (HALF_W - d.r - rand(0, 200));
      vx = -side * Math.abs(vx);
    } else if (chance(0.5)) vx = -vx;
    this.enemies.push({
      type, x, y, vx, vy: rand(d.vy[0], d.vy[1]), r: d.r,
      hp: d.hp * hpMul, maxHp: d.hp * hpMul, dmg: d.dmg * dm.pow(1.3, li) * dm.pow(1.12, sec), reward: d.reward * dm.pow(1.4, li) * dm.pow(1.15, sec),
      rot: rand(0, Math.PI * 2), spin: rand(-2, 2), hitFlash: 0, fireT: rand(0.5, 2), big: !!d.big,
      seed: this.seed++, dead: false,
    });
  }

  private spawnScrap(li: number, x: number, y: number) {
    const n = 3 + Math.floor(random() * 4);
    const v = 1.2 * dm.pow(1.4, li);
    for (let i = 0; i < n; i++) this.addPickup('scrap', x + rand(-30, 30), y + rand(-30, 30), v);
  }

  private addPickup(kind: PickupKind, x: number, y: number, value: number): Pickup {
    const r = kind === 'ring' ? 40 : kind === 'artifact' ? 16 : kind === 'scrap' ? 7 : 12;
    const p: Pickup = { kind, x, y, vx: 0, vy: 0, value, r, taken: false, t: rand(0, 10) };
    this.pickups.push(p);
    return p;
  }

  // ───────────────────────── enemies ─────────────────────────

  private updateEnemies(dt: number) {
    const sh = this.ship;
    const bottom = this.camBottom - 250;
    const flying = this.phase !== 'countdown';
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = ENEMIES[e.type];
      e.hitFlash = Math.max(0, e.hitFlash - dt * 6);
      e.rot += e.spin * dt;
      switch (d.behaviour) {
        case 'float':
          e.x += (e.vx + dm.sin(this.time * 1.5 + e.seed) * 20) * dt;
          break;
        case 'dive':
          if (flying && e.y < this.camTop && e.y > sh.y) e.vx += clamp(sh.x - e.x, -1, 1) * 140 * dt;
          e.vx = clamp(e.vx, -160, 160);
          e.x += e.vx * dt;
          break;
        case 'shooter':
          e.x += e.vx * dt;
          if (flying && d.fireRate && e.y < this.camTop && e.y > sh.y + 60 && !sh.dead) {
            e.fireT -= dt;
            if (e.fireT <= 0) {
              e.fireT = 1 / d.fireRate + rand(0, 0.6);
              const ang = dm.atan2(sh.x - e.x, sh.y - e.y);
              const n = e.big ? 3 : 1;
              for (let i = 0; i < n; i++) {
                const a = ang + (i - (n - 1) / 2) * 0.25;
                this.bullets.push({ x: e.x, y: e.y - e.r * 0.5, vx: dm.sin(a) * 260, vy: dm.cos(a) * 260, dmg: e.dmg * 0.4, life: 4, crit: false, enemy: true });
              }
            }
          }
          break;
        case 'ghost':
          e.x += e.vx * dt;
          e.vx += dm.sin(this.time * 3 + e.seed) * 300 * dt;
          if (Math.abs(e.x) > HALF_W + 200) e.dead = true;
          break;
        default:
          e.x += e.vx * dt;
      }
      // fixed patterns: everything ping-pongs between the field edges
      if (d.behaviour !== 'ghost') {
        const lim = HALF_W - e.r;
        if ((e.x > lim && e.vx > 0) || (e.x < -lim && e.vx < 0)) e.vx = -e.vx;
      }
      e.y += e.vy * dt;
      if (e.y < bottom || e.y < 30) e.dead = true;
    }
    if (this.enemies.length > 200 || this.time % 1 < dt) this.enemies = this.enemies.filter((e) => !e.dead);
  }

  private damageEnemy(e: Enemy, dmg: number, crit: boolean) {
    if (e.dead) return;
    e.hp -= dmg;
    e.hitFlash = 1;
    if (crit) this.addFloater(e.x, e.y + e.r, `${fmt(dmg)}!`, '#ffd54a');
    if (e.hp <= 0) this.killEnemy(e, true);
  }

  private killEnemy(e: Enemy, rewarded: boolean) {
    e.dead = true;
    const s = this.stats;
    this.explode(e.x, e.y, e.r, e.type === 'ghost' ? '#bfeaff' : e.big ? '#ff9a3c' : '#ffc95c');
    this.events.push(e.big ? 'bigboom' : 'boom');
    if (!rewarded) return;
    this.kills++;
    this.killsByType[e.type] = (this.killsByType[e.type] ?? 0) + 1;
    // combo chain
    this.combo = this.comboT > 0 ? this.combo + 1 : 1;
    this.comboT = s.comboWindow;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    if (this.combo >= 5 && this.combo % 5 === 0) this.addFloater(this.ship.x, this.ship.y + 70, `COMBO ${this.combo}`, '#ff8a3b');
    const cr = e.reward * s.creditMul * this.comboMul;
    this.creditsKills += cr;
    this.addFloater(e.x, e.y, `+${fmt(cr)}`, '#9dff9d');
    if (s.fuelPerKill > 0 && this.ship.fuel > 0) this.ship.fuel = Math.min(this.ship.maxFuel, this.ship.fuel + s.fuelPerKill);
    if (chance(0.2)) this.addPickup('scrap', e.x, e.y, e.reward * 0.3);
    if (e.big) {
      this.bossKills++;
      this.addPickup('dust', e.x, e.y, 3 + this.layer);
      this.spawnScrap(this.layer, e.x, e.y);
      this.shake = 10;
    }
    if (e.type === 'ghost') {
      this.ghostKilled = true;
      this.addPickup('dust', e.x, e.y, 25);
      this.showBanner('GEISTERSCHIFF ZERSTÖRT', 'Etwas Seltsames wurde freigeschaltet', '#bfeaff');
    }
  }

  // ───────────────────────── weapons ─────────────────────────

  private visibleEnemiesAbove(fromY: number, maxDy: number): Enemy[] {
    return this.enemies.filter((e) => !e.dead && e.y > fromY - 20 && e.y - fromY < maxDy && e.y < this.camTop + 40 && Math.abs(e.x) < HALF_W + 20);
  }

  private nearestAbove(x: number, y: number, targets: Enemy[], cone = true): Enemy | null {
    let best: Enemy | null = null;
    let bestD = Infinity;
    for (const e of targets) {
      const dx = e.x - x;
      const dy = e.y - y;
      if (dy < 10 || (cone && Math.abs(dx) > dy * 0.9 + 60)) continue;
      const dd = dx * dx + dy * dy;
      if (dd < bestD) {
        bestD = dd;
        best = e;
      }
    }
    return best;
  }

  private updateWeapons(dt: number) {
    const s = this.stats;
    const sh = this.ship;
    this.laserTarget = null;
    if (!this.weaponsOn) return;
    const targets = this.visibleEnemiesAbove(sh.y, 720);

    // blaster with aim assist
    this.fireT -= dt;
    if (this.fireT <= 0) {
      this.fireT = Math.max(0, this.fireT + 1 / s.fireRate);
      const best = this.nearestAbove(sh.x, sh.y, targets);
      const aim = best ? clamp(dm.atan2(best.x - sh.x, best.y - sh.y), -0.6, 0.6) : 0;
      const n = s.barrels;
      for (let i = 0; i < n; i++) {
        const a = aim + (i - (n - 1) / 2) * 0.1;
        const crit = random() < s.crit;
        this.bullets.push({
          x: sh.x + dm.sin(a) * 18, y: sh.y + 22, vx: dm.sin(a) * 1000 + sh.vx * 0.2, vy: dm.cos(a) * 1000 + Math.max(0, sh.vy),
          dmg: s.damage * (crit ? 2.5 : 1), life: 1.1, crit, enemy: false,
        });
      }
      this.shotsFired += n;
      this.events.push('shoot');
    }

    // wingman drone
    const w = this.wingman;
    if (w.on) {
      w.fireT -= dt;
      if (w.fireT <= 0) {
        w.fireT += 1 / s.wingmanRate;
        if (w.fireT < 0) w.fireT = 0;
        const t = this.nearestAbove(w.x, w.y, targets, false);
        if (t) {
          const a = dm.atan2(t.x - w.x, t.y - w.y);
          this.bullets.push({ x: w.x, y: w.y, vx: dm.sin(a) * 900, vy: dm.cos(a) * 900 + Math.max(0, sh.vy), dmg: s.damage * s.wingmanDmg, life: 1.1, crit: false, enemy: false });
          this.shotsFired++;
        }
      }
    }

    // missiles
    if (s.missileCount > 0) {
      this.missileT -= dt;
      if (this.missileT <= 0 && targets.length) {
        this.missileT = s.missileCooldown;
        const sorted = [...targets].sort((a, b) => b.hp - a.hp);
        for (let i = 0; i < s.missileCount; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          const crit = random() < s.crit;
          this.missiles.push({ x: sh.x + side * 14, y: sh.y, vx: side * 220, vy: sh.vy + 100, dmg: s.missileDamage * (crit ? 2.5 : 1), life: 3.5, target: sorted[i % sorted.length] });
        }
        this.shotsFired += s.missileCount;
      }
    }

    // laser
    if (s.laserDps > 0) {
      let best: Enemy | null = null;
      let bestD = 650 * 650;
      for (const e of targets) {
        const dd = dm.sq(e.x - sh.x) + dm.sq(e.y - sh.y);
        if (dd < bestD) {
          bestD = dd;
          best = e;
        }
      }
      if (best) {
        this.laserTarget = best;
        this.damageEnemy(best, s.laserDps * dt, false);
        this.shotsFired++;
        if (chance(0.5)) this.sparks(best.x, best.y, '#ff9df5', 1);
      }
    }
  }

  private updateWingmanPos(dt: number) {
    const w = this.wingman;
    if (!w.on) return;
    w.a += dt * 2.2;
    w.x = this.ship.x + dm.cos(w.a) * 40;
    w.y = this.ship.y + 8 + dm.sin(w.a) * 14;
  }

  private updateProjectiles(dt: number) {
    const sh = this.ship;
    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) continue;
      if (b.enemy) {
        if (!sh.dead && dm.sq(b.x - sh.x) + dm.sq(b.y - sh.y) < dm.sq(SHIP_R + 5)) {
          b.life = 0;
          this.damageShip(b.dmg);
        }
        continue;
      }
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (dm.sq(b.x - e.x) + dm.sq(b.y - e.y) < dm.sq(e.r + 4)) {
          b.life = 0;
          this.damageEnemy(e, b.dmg, b.crit);
          this.sparks(b.x, b.y, b.crit ? '#ffd54a' : '#bff6ff', 3);
          break;
        }
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);

    for (const m of this.missiles) {
      m.life -= dt;
      if (!m.target || m.target.dead) {
        const cands = this.visibleEnemiesAbove(sh.y, 900);
        m.target = cands.length ? pick(cands) : null;
      }
      if (m.target) {
        const dx = m.target.x - m.x;
        const dy = m.target.y - m.y;
        const d = dm.hypot(dx, dy) || 1;
        m.vx += (dx / d) * 2600 * dt;
        m.vy += (dy / d) * 2600 * dt;
      } else m.vy += 1500 * dt;
      const rel = dm.hypot(m.vx, m.vy - sh.vy) || 1;
      const cap = 950;
      if (rel > cap) {
        m.vx *= cap / rel;
        m.vy = sh.vy + (m.vy - sh.vy) * (cap / rel);
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (chance(0.6)) this.particles.push({ x: m.x, y: m.y, vx: rand(-20, 20), vy: rand(-20, 20), life: 0.35, max: 0.35, size: 2, color: '#ffc27a', grow: 0 });
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (dm.sq(m.x - e.x) + dm.sq(m.y - e.y) < dm.sq(e.r + 6)) {
          m.life = 0;
          this.damageEnemy(e, m.dmg, false);
          this.explode(m.x, m.y, 14, '#ffc95c');
          for (const o of this.enemies) if (o !== e && !o.dead && dm.sq(o.x - m.x) + dm.sq(o.y - m.y) < 60 * 60) this.damageEnemy(o, m.dmg * 0.4, false);
          break;
        }
      }
    }
    this.missiles = this.missiles.filter((m) => m.life > 0);
  }

  // ───────────────────────── pickups ─────────────────────────

  private updatePickups(dt: number) {
    const sh = this.ship;
    const s = this.stats;
    const bottom = this.camBottom - 100;
    const flying = this.phase !== 'countdown';
    for (const p of this.pickups) {
      if (p.taken) continue;
      p.t += dt;
      const dx = sh.x - p.x;
      const dy = sh.y - p.y;
      const d = dm.hypot(dx, dy);
      if (flying && p.kind !== 'ring' && !sh.dead && d < s.magnet + p.r) {
        // stronger magnets also pull harder the closer things get
        const pull = (900 + Math.abs(sh.vy) * 3) * s.magnetPull * (1 + (s.magnetPull - 1) * 0.5 * (1 - d / (s.magnet + p.r)));
        p.vx += (dx / (d || 1)) * pull * dt;
        p.vy += (dy / (d || 1)) * pull * dt;
        p.vx *= 0.92;
        p.vy *= 0.92;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'ring' && Math.abs(p.x) > HALF_W - p.r && p.x * p.vx > 0) p.vx = -p.vx;
      if (p.y < bottom) p.taken = true;
      if (sh.dead || !flying) continue;
      const hit = p.kind === 'ring' ? Math.abs(dx) < p.r - 6 && Math.abs(dy) < 14 : d < p.r + SHIP_R;
      if (hit) {
        p.taken = true;
        this.collect(p);
      }
    }
    this.pickups = this.pickups.filter((p) => !p.taken);
  }

  private collect(p: Pickup) {
    const sh = this.ship;
    const s = this.stats;
    switch (p.kind) {
      case 'scrap': {
        const v = p.value * s.creditMul;
        this.creditsPickups += v;
        this.scrapPickups++;
        this.events.push('pickup');
        break;
      }
      case 'fuel':
      {
        // a canister always counts – on an empty tank it re-lights the current stage
        const relight = sh.fuel <= 0 && !sh.dead;
        sh.fuel = Math.min(sh.maxFuel, sh.fuel + sh.maxFuel * 0.14);
        this.fuelPickups++;
        this.events.push('fuel');
        this.addFloater(p.x, p.y, relight ? 'NEU GEZÜNDET!' : '+TREIBSTOFF', '#7dffb2');
        if (relight && this.phase === 'ending') {
          // caught a canister while already coasting out: the flight goes on
          this.phase = 'flight';
          this.fallT = 0;
          if (this.banner?.title === 'ANTRIEB AUS') this.banner = null;
        }
        break;
      }
      case 'nitro':
        sh.nitro = Math.min(sh.maxNitro, sh.nitro + sh.maxNitro * 0.3);
        this.events.push('fuel');
        this.addFloater(p.x, p.y, '+NITRO', '#6fc8ff');
        break;
      case 'dust':
        this.stardust += p.value;
        this.events.push('dust');
        this.addFloater(p.x, p.y, `+${p.value} STAUB`, '#d7a6ff');
        this.sparks(p.x, p.y, '#d7a6ff', 10);
        break;
      case 'ring': {
        sh.vy += 70 + Math.abs(sh.vy) * 0.08;
        this.rings++;
        this.creditsPickups += 5 * dm.pow(1.4, this.layer) * s.creditMul;
        this.events.push('ring');
        this.addFloater(p.x, p.y + 20, 'BOOST', '#7fe7ff');
        this.sparks(p.x, p.y, '#7fe7ff', 18);
        break;
      }
      case 'repair':
        sh.hp = Math.min(sh.maxHp, sh.hp + sh.maxHp * 0.3);
        this.addFloater(p.x, p.y, '+REPARATUR', '#ff8fa3');
        this.events.push('fuel');
        break;
      case 'artifact': {
        if (!p.id) break;
        this.artifactsFound.push(p.id);
        const a = ARTIFACT_BY_ID[p.id];
        this.stardust += 10;
        this.events.push('artifact');
        this.showBanner(`ARTEFAKT: ${a.name.toUpperCase()}`, a.lore, '#ffd54a');
        this.sparks(p.x, p.y, '#ffd54a', 30);
        break;
      }
    }
  }

  // ───────────────────────── ship damage ─────────────────────────

  private collideShip() {
    const sh = this.ship;
    const s = this.stats;
    for (const e of this.enemies) {
      if (e.dead || e.type === 'ghost') continue;
      const rr = e.r + SHIP_R - 4;
      if (dm.sq(e.x - sh.x) + dm.sq(e.y - sh.y) > rr * rr) continue;
      if (s.reserveRam && sh.reserveT > 0) {
        // Salve: plough through – small things die, big ones take a beating, no damage, no slow-down
        if (e.big) {
          if (sh.invuln > 0) continue;
          this.damageEnemy(e, s.ramDamage * 6, false);
          sh.invuln = 0.3;
        } else this.killEnemy(e, false);
        this.shake = Math.max(this.shake, 5);
        continue;
      }
      if (e.big) {
        if (sh.invuln > 0) continue;
        this.damageEnemy(e, s.ramDamage * 3, false);
        this.damageShip(e.dmg);
        sh.vy *= 1 - Math.min(0.8, s.ramSlow * 1.6);
        sh.invuln = 0.6;
        sh.vx = Math.sign(sh.x - e.x || 1) * 300;
      } else {
        const killed = e.hp <= s.ramDamage;
        this.damageEnemy(e, s.ramDamage, false);
        if (!killed) this.killEnemy(e, false);
        if (s.bounce > 0) {
          // Prallpanzer: bounce off upward instead of losing speed
          sh.vy += s.bounce * (killed ? 1 : 0.6);
          this.bounces++;
          this.addFloater(sh.x, sh.y + 30, 'PRALL!', '#ffd54a');
          if (sh.invuln <= 0) {
            this.damageShip(e.dmg * 0.5);
            sh.invuln = 0.2;
          }
        } else if (sh.invuln <= 0) {
          // short grace period so a cluster does not chain-kill the ship in one frame
          this.damageShip(e.dmg);
          sh.vy *= 1 - s.ramSlow * (killed ? 0.5 : 1);
          sh.invuln = 0.2;
        }
      }
      this.shake = Math.max(this.shake, e.big ? 10 : 4);
      if (sh.dead) return;
    }
  }

  private damageShip(d: number) {
    const sh = this.ship;
    if (sh.dead) return;
    d *= 1 - this.stats.armor;
    if (sh.shield > 0) {
      const absorbed = Math.min(sh.shield, d);
      sh.shield -= absorbed;
      d -= absorbed;
      this.sparks(sh.x, sh.y, '#7fc8ff', 8);
    }
    sh.shieldDelay = 2;
    if (d <= 0) return;
    sh.hp -= d;
    this.damageTaken += d;
    this.events.push('hit');
    this.addFloater(sh.x + rand(-20, 20), sh.y - 20, `-${fmt(d)}`, '#ff6b6b');
    if (sh.hp <= 0) {
      sh.hp = 0;
      sh.dead = true;
      sh.thrusting = false;
      this.explode(sh.x, sh.y, 40, '#ff9147');
      this.explode(sh.x, sh.y, 25, '#ffffff');
      this.shake = 14;
      this.events.push('die');
      this.showBanner('ZERSTÖRT', `bei ${fmt(this.meters)} m`, '#ff6b6b');
    }
  }

  // ───────────────────────── fx ─────────────────────────

  private emitExhaust(strong: boolean, booster: boolean) {
    const sh = this.ship;
    const cols = this.trailColors;
    const n = strong ? 3 : 2;
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x: sh.x + rand(-5, 5), y: sh.y - 30, vx: rand(-30, 30) - sh.vx * 0.2, vy: sh.vy - rand(160, 300),
        life: rand(0.2, 0.45) * (strong ? 1.4 : 1), max: 0.45, size: strong ? 3 : 2, color: pick(cols), grow: -2,
      });
    }
    if (strong) {
      this.particles.push({ x: sh.x + rand(-3, 3), y: sh.y - 34, vx: rand(-10, 10), vy: sh.vy - rand(250, 350), life: 0.3, max: 0.3, size: 3, color: '#6fc8ff', grow: -3 });
    }
    if (booster) {
      for (const side of [-1, 1]) {
        this.particles.push({
          x: sh.x + side * 15, y: sh.y - 24, vx: rand(-20, 20), vy: sh.vy - rand(200, 320), life: rand(0.3, 0.5), max: 0.5,
          size: 3, color: pick(['#fff2a8', '#ffb84d', '#ff7a2e']), grow: -2,
        });
      }
    }
    if (chance(0.5) && LAYERS[this.layer].density > 0.6) {
      this.particles.push({ x: sh.x + rand(-6, 6), y: sh.y - 45, vx: rand(-20, 20), vy: sh.vy - rand(60, 120), life: 1, max: 1, size: 3, color: '#d9dde6', grow: 3 });
    }
  }

  explode(x: number, y: number, r: number, color: string) {
    const n = Math.min(36, 8 + r);
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(40, 200) * (r / 20);
      this.particles.push({
        x, y, vx: dm.cos(a) * sp, vy: dm.sin(a) * sp + this.ship.vy * 0.5, life: rand(0.3, 0.8), max: 0.8,
        size: Math.round(rand(1, 3) * Math.max(1, r / 25)), color: i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? color : '#a8432a', grow: -1,
      });
    }
  }

  sparks(x: number, y: number, color: string, n: number) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(50, 200);
      this.particles.push({ x, y, vx: dm.cos(a) * sp, vy: dm.sin(a) * sp + this.ship.vy * 0.7, life: rand(0.15, 0.4), max: 0.4, size: 1, color, grow: 0 });
    }
  }

  addFloater(x: number, y: number, text: string, color: string) {
    if (this.floaters.length > 30) this.floaters.shift();
    this.floaters.push({ x, y, text, color, life: 1.2, size: 1 });
  }

  private updateFx(dt: number) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      p.size = Math.max(1, p.size + p.grow * dt);
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
    for (const f of this.floaters) {
      f.y += (40 + Math.max(0, this.ship.vy)) * dt;
      f.life -= dt;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
    for (const d of this.debris) {
      d.vy -= physicsAt(Math.max(0, d.y)).gravity * 2 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.life -= dt;
    }
    this.debris = this.debris.filter((d) => d.life > 0);
    for (const s of this.shocks) {
      s.t += dt;
      s.r = s.max * Math.min(1, s.t / 0.35);
      s.x = this.ship.x;
      s.y = this.ship.y;
    }
    this.shocks = this.shocks.filter((s) => s.t < 0.5);
    if (this.banner) {
      this.banner.t -= dt;
      if (this.banner.t <= 0) this.banner = null;
    }
    this.shake = Math.max(0, this.shake - dt * 30);
  }

  // ───────────────────────── result ─────────────────────────

  result(): RunResult {
    return this.withRng(() => this.buildResult());
  }

  private buildResult(): RunResult {
    let bonusCredits = 0;
    let bonusDust = 0;
    for (const li of this.newLayers) {
      bonusCredits += LAYERS[li].firstReach.credits;
      bonusDust += LAYERS[li].firstReach.stardust;
    }
    const newRecord = this.maxY > this.save.stats.bestAlt && this.save.stats.runs > 0;
    if (newRecord) bonusCredits += this.credits * 0.1;
    return {
      maxAlt: this.maxY,
      topSpeedKmh: Math.round(this.topSpeed * KMH_PER_UNIT),
      endless: this.endless,
      endlessMeters: this.endlessMeters,
      sector: this.endless ? this.sector + 1 : 0,
      maxMeters: unitsToMeters(this.maxY),
      endMeters: this.meters,
      maxLayer: this.maxLayer,
      newLayers: this.newLayers,
      kills: this.kills,
      killsByType: this.killsByType,
      bossKills: this.bossKills,
      creditsAltitude: Math.floor(this.creditsAlt),
      creditsKills: Math.floor(this.creditsKills),
      creditsPickups: Math.floor(this.creditsPickups),
      creditsBonus: Math.floor(bonusCredits),
      credits: Math.floor(this.credits + bonusCredits),
      stardust: this.stardust + bonusDust,
      perfectLaunch: this.perfect,
      launchQuality: this.launchQuality,
      rings: this.rings,
      fuelPickups: this.fuelPickups,
      scrapPickups: this.scrapPickups,
      died: this.ship.dead,
      damageTaken: this.damageTaken,
      hpLeft: this.ship.hp / this.ship.maxHp,
      fuelAtClouds: this.fuelAtClouds,
      nitroTime: this.nitroTime,
      bestCombo: this.bestCombo,
      shockKills: this.shockKills,
      bounces: this.bounces,
      reserveUsed: this.reserveUsed,
      reserveAllUsed: this.stats.reserveCharges > 0 && this.ship.reserveLeft === 0,
      skipped: this.skipped,
      shotsFired: this.shotsFired,
      wiggles: this.wiggles,
      cutTime: this.cutTime,
      duration: this.time,
      artifacts: this.artifactsFound,
      ghost: this.ghostKilled,
      newRecord,
    };
  }
}

/** Where on the layer ladder (0..1 overall) a world height is – used by the HUD altimeter. */
export function ladderPos(y: number): number {
  const i = layerIndexAt(y);
  const within = Math.min(1, (y - LAYER_START[i]) / LAYERS[i].units);
  return (i + within) / LAYERS.length;
}
