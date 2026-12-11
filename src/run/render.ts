// Pixel-art renderer. The game is drawn into a small low-res canvas (1 px = 3 world units)
// which CSS scales up by an integer factor with `image-rendering: pixelated`.

import { LAYERS, layerIndexAt, layerProgress, unitsToMeters } from '../data/layers';
import { SKIN_BY_ID, type SkinDef } from '../data/modules';
import type { SaveData } from '../save';
import { HALF_W, KMH_PER_UNIT, PERFECT_CENTER, SHIP_SCREEN, ladderPos, type Run } from './run';
import type { Enemy, Pickup } from './types';
import { clamp, fmt, fmtAlt, hexToRgb, mixColor } from '../util';
import { hash, ring, disc, shadeHex, type Sprite } from '../gfx/pixel';
import { drawText, textWidth } from '../gfx/font';
import {
  artifactSprite, boosterSprite, cloudSprite, enemySprite, flashOf, iconSprite, moonSprite, pickupSprite, shipGear, shipSprite, towerSprite,
} from '../gfx/sprites';

/** World units per buffer pixel. */
export const U = 3;
const TARGET_H = 340;
/** Fuel bar colour per rocket stage (index = stage - 1). */
const STAGE_COLORS = ['#2f8f4e', '#3fa0c8'];

const STARS = Array.from({ length: 220 }, (_, i) => ({
  x: hash(i * 3.1), y: hash(i * 7.7), big: hash(i * 1.3) > 0.88, d: 0.02 + hash(i * 5.9) * 0.08, tw: hash(i * 9.1) * 6,
}));

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((r) => r.map((v) => (v + 0.5) / 16));

export class Renderer {
  ctx: CanvasRenderingContext2D;
  /** Buffer size in game pixels. */
  W = 0;
  H = 0;
  /** CSS pixels per game pixel. */
  scale = 1;
  private cx = 0;
  private camTop = 0;
  private shakeX = 0;
  private shakeY = 0;
  /** Smoothed 0..1 speed feel (drives look-ahead and speed lines). */
  private rush = 0;
  private rushOff = 0;
  private rushT = 0;
  private sky: HTMLCanvasElement = document.createElement('canvas');
  private skyKey = '';

  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const iw = window.innerWidth;
    const ih = window.innerHeight;
    this.scale = Math.max(1, Math.min(Math.round(ih / TARGET_H), Math.floor(iw / 250)));
    this.W = Math.ceil(iw / this.scale);
    this.H = Math.ceil(ih / this.scale);
    this.canvas.width = this.W;
    this.canvas.height = this.H;
    this.canvas.style.width = `${this.W * this.scale}px`;
    this.canvas.style.height = `${this.H * this.scale}px`;
    this.cx = Math.floor(this.W / 2);
    this.ctx.imageSmoothingEnabled = false;
    this.skyKey = '';
  }

  screenToWorldX = (cssPx: number) => (cssPx / this.scale - this.cx) * U;

  private sx(x: number) {
    return Math.round(this.cx + x / U + this.shakeX);
  }
  private sy(y: number) {
    return Math.round((this.camTop - y) / U + this.shakeY);
  }

  // ───────────────────────── frame ─────────────────────────

  draw(run: Run, save: SaveData) {
    // the faster you climb, the lower the ship sits: more look-ahead, feels like being pushed
    const target = run.phase === 'flight' && !run.skipping ? clamp((run.ship.vy - 50) / 130, 0, 1) : 0;
    this.rush += (target - this.rush) * Math.min(1, 0.05 * (run.paused || run.edgePrompt ? 0 : 1));
    this.camTop = run.ship.y + this.H * U * (SHIP_SCREEN + 0.08 * this.rush);
    const buzz = save.settings.shake && run.ship.nitroOn ? 0.6 : 0;
    const shake = save.settings.shake ? Math.max(run.shake, buzz) / U : 0;
    this.shakeX = Math.round((Math.random() - 0.5) * shake);
    this.shakeY = Math.round((Math.random() - 0.5) * shake);
    const skin = SKIN_BY_ID[save.skin] ?? SKIN_BY_ID['default'];

    this.drawSky(run);
    this.drawDecor(run);
    this.drawGround(run);
    if (run.skipping) this.drawSpeedLines(run);
    else if (this.rush > 0.05) this.drawRushLines(run);

    for (const p of run.pickups) this.drawPickup(p, run.time);
    for (const e of run.enemies) if (!e.dead) this.drawEnemy(e, run.time);
    this.drawDebris(run, skin);
    this.drawLaser(run);
    this.drawProjectiles(run);
    this.drawShocks(run);
    if (run.wingman.on && !run.ship.dead) this.blit(iconSprite('drone'), this.sx(run.wingman.x), this.sy(run.wingman.y));
    if (!run.ship.dead) this.drawShip(run, skin);
    this.drawParticles(run);
    this.drawFieldEdges();
    this.drawFloaters(run);
    this.drawHud(run, save);
  }

  /** Catapult flight: streaks rushing past, denser the faster we go. */
  private drawSpeedLines(run: Run) {
    const ctx = this.ctx;
    const n = 26;
    const speed = Math.min(1, run.ship.vy / 3000);
    for (let i = 0; i < n; i++) {
      const x = Math.floor(hash(i * 7.3) * this.W);
      const len = 12 + Math.floor(hash(i * 3.1) * 30 * (0.4 + speed));
      const y = Math.floor((((hash(i * 1.7) * this.H + run.time * (400 + 900 * speed)) % (this.H + len)) - len));
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.55)' : 'rgba(191,230,255,0.3)';
      ctx.fillRect(x, y, 1, len);
    }
  }

  /** Normal flight: streaks that move with the real climb speed, more of them the faster you go. */
  private drawRushLines(run: Run) {
    const ctx = this.ctx;
    const n = Math.round(4 + 22 * this.rush);
    const dt = clamp(run.time - this.rushT, 0, 0.1);
    this.rushT = run.time;
    this.rushOff += (Math.max(0, run.ship.vy) / U) * dt;
    const alpha = 0.12 + 0.3 * this.rush;
    for (let i = 0; i < n; i++) {
      const x = Math.floor(hash(i * 7.3 + 1) * this.W);
      const len = Math.round(4 + hash(i * 3.1 + 2) * 14 * (0.3 + this.rush));
      const off = this.rushOff * (0.8 + hash(i * 2.3) * 0.6);
      const y = Math.floor((((hash(i * 1.7 + 3) * this.H + off) % (this.H + len)) + this.H + len) % (this.H + len)) - len;
      ctx.fillStyle = i % 3 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(191,230,255,${alpha * 0.6})`;
      ctx.fillRect(x, y, 1, len);
    }
  }

  /** Idle hangar background: the ship waiting on the pad. */
  drawMenu(run: Run, save: SaveData) {
    this.camTop = run.ship.y + this.H * U * 0.82;
    this.shakeX = this.shakeY = 0;
    this.drawSky(run);
    this.drawDecor(run);
    this.drawGround(run);
    this.drawShip(run, SKIN_BY_ID[save.skin] ?? SKIN_BY_ID['default']);
  }

  private blit(s: Sprite, x: number, y: number, flash = false) {
    this.ctx.drawImage(flash ? flashOf(s) : s, Math.round(x - s.width / 2), Math.round(y - s.height / 2));
  }

  // ───────────────────────── background ─────────────────────────

  private skyColors(y: number): [string, string, number] {
    const i = layerIndexAt(y);
    const t = layerProgress(y);
    const a = LAYERS[i];
    const b = LAYERS[Math.min(i + 1, LAYERS.length - 1)];
    // blend only in the upper 35% of a layer, in coarse steps (keeps the cached sky stable)
    const k = Math.round(clamp((t - 0.65) / 0.35, 0, 1) * 10) / 10;
    return [mixColor(a.skyTop, b.skyTop, k), mixColor(a.skyBottom, b.skyBottom, k), a.stars + (b.stars - a.stars) * k];
  }

  /** Banded, ordered-dithered sky gradient, cached until the colours change. */
  private drawSky(run: Run) {
    const [top, bottom, stars] = this.skyColors(run.ship.y);
    const key = `${top}${bottom}${this.W}x${this.H}`;
    if (key !== this.skyKey) {
      this.skyKey = key;
      this.sky.width = this.W;
      this.sky.height = this.H;
      const sctx = this.sky.getContext('2d')!;
      const img = sctx.createImageData(this.W, this.H);
      const a = hexToRgb(top);
      const b = hexToRgb(bottom);
      const N = 7;
      const bands = Array.from({ length: N }, (_, i) => {
        const t = i / (N - 1);
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t].map(Math.round);
      });
      for (let y = 0; y < this.H; y++) {
        const f = (y / Math.max(1, this.H - 1)) * (N - 1);
        const row = BAYER[y & 3];
        for (let x = 0; x < this.W; x++) {
          const c = bands[Math.min(N - 1, Math.floor(f + row[x & 3]))];
          const o = (y * this.W + x) * 4;
          img.data[o] = c[0];
          img.data[o + 1] = c[1];
          img.data[o + 2] = c[2];
          img.data[o + 3] = 255;
        }
      }
      sctx.putImageData(img, 0, 0);
    }
    const ctx = this.ctx;
    ctx.drawImage(this.sky, 0, 0);

    if (stars > 0.05) {
      const n = Math.floor(STARS.length * Math.min(1, stars));
      const camPx = this.camTop / U;
      for (let i = 0; i < n; i++) {
        const s = STARS[i];
        const x = Math.floor(s.x * this.W);
        const y = Math.floor((((s.y * this.H + camPx * s.d) % this.H) + this.H) % this.H);
        const on = Math.sin(run.time * 2 + s.tw) > -0.6;
        ctx.fillStyle = on ? '#ffffff' : '#8f8ca0';
        ctx.fillRect(x, y, 1, 1);
        if (s.big && on) {
          ctx.fillStyle = '#8f8ca0';
          ctx.fillRect(x - 1, y, 1, 1);
          ctx.fillRect(x + 1, y, 1, 1);
          ctx.fillRect(x, y - 1, 1, 1);
          ctx.fillRect(x, y + 1, 1, 1);
        }
      }
    }
  }

  private drawDecor(run: Run) {
    const ctx = this.ctx;
    const li = run.layer;
    const deco = LAYERS[li].deco;
    const W = this.W;
    const H = this.H;

    if (deco === 'moon' || deco === 'stars') {
      const t = deco === 'moon' ? layerProgress(run.ship.y) : 0;
      const r = Math.round((12 + t * 80) / 4) * 4 + 2;
      this.blit(moonSprite(r), Math.round(W * 0.8), Math.round(H * (0.24 - t * 0.1)));
    }

    if (deco === 'stars' && li === 5) {
      // the earth below, curving away
      const p = layerProgress(run.ship.y);
      const R = W * (1.6 - p * 0.9);
      const cy = H + R * 0.75 + p * H * 0.4;
      for (let x = 0; x < W; x++) {
        const dx = x - W / 2;
        if (Math.abs(dx) >= R) continue;
        const top = Math.round(cy - Math.sqrt(R * R - dx * dx));
        if (top >= H) continue;
        ctx.fillStyle = '#8fd8ff';
        ctx.fillRect(x, top, 1, 1);
        ctx.fillStyle = '#3f8fe8';
        ctx.fillRect(x, top + 1, 1, 2);
        ctx.fillStyle = '#1f4f9f';
        ctx.fillRect(x, top + 3, 1, H - top);
        if (hash(Math.floor(x / 9)) > 0.6) {
          ctx.fillStyle = '#2f7f4e';
          ctx.fillRect(x, top + 5 + Math.floor(hash(Math.floor(x / 9) * 3) * 6), 1, 3 + Math.floor(hash(Math.floor(x / 5)) * 4));
        }
      }
    }

    if (deco === 'aurora' || (li > 0 && LAYERS[li - 1].deco === 'aurora' && layerProgress(run.ship.y) < 0.3)) {
      ctx.globalAlpha = 0.28;
      for (let band = 0; band < 3; band++) {
        const base = H * (0.12 + band * 0.11);
        ctx.fillStyle = band === 1 ? '#8a5cff' : '#3cffaa';
        for (let x = 0; x < W; x += 2) {
          const y = Math.round(base + Math.sin(x * 0.03 + run.time * 0.6 + band) * 12 + Math.sin(x * 0.08 + run.time) * 4);
          const len = 10 + Math.round(6 * Math.sin(x * 0.05 + band * 2 + run.time * 0.4));
          ctx.fillRect(x, y, 2, len);
        }
      }
      ctx.globalAlpha = 1;
    }

    // clouds (world-space)
    const cell = 130;
    const k0 = Math.floor((this.camTop - H * U - 200) / cell);
    const k1 = Math.ceil((this.camTop + 200) / cell);
    for (let k = k0; k <= k1; k++) {
      const y = k * cell + hash(k) * 60;
      if (y < 90) continue;
      const l = LAYERS[layerIndexAt(y)];
      const amount = l.deco === 'clouds' ? 1 : l.deco === 'hills' ? 0.45 : l.deco === 'highclouds' ? 0.35 : 0;
      if (amount <= 0 || hash(k * 2.3) > amount) continue;
      const x = (hash(k * 4.1) - 0.5) * (HALF_W * 2 + 500);
      const px = this.sx(x);
      const py = this.sy(y);
      if (l.deco === 'highclouds') {
        const w = 30 + Math.floor(hash(k * 6.7) * 50);
        ctx.globalAlpha = 0.4;
        ctx.fillStyle = '#eeecf4';
        ctx.fillRect(px - w / 2, py, w, 1);
        ctx.fillRect(px - w / 3, py + 1, (w * 2) / 3, 1);
        ctx.globalAlpha = 1;
      } else {
        this.blit(cloudSprite(k & 3, 20 + Math.floor(hash(k * 6.7) * 4) * 8), px, py);
      }
    }

    if (deco === 'asteroids') {
      for (let i = 0; i < 36; i++) {
        const y = Math.floor((((hash(i * 3) * H + (this.camTop / U) * 0.15) % H) + H) % H);
        const s = 1 + Math.floor(hash(i * 7) * 3);
        ctx.fillStyle = s > 2 ? '#6d5a4a' : '#43362c';
        ctx.fillRect(Math.floor(hash(i * 11) * W), y, s, s);
      }
    }

    if (deco === 'void' || deco === 'edge') {
      for (let i = 0; i < 90; i++) {
        const y = Math.floor((((hash(i * 5) * H + (this.camTop / U) * 0.05) % H) + H) % H);
        const on = Math.sin(run.time * 1.5 + i) > 0.2;
        if (!on) continue;
        ctx.fillStyle = i % 3 ? '#6b3fa0' : '#a020f0';
        ctx.fillRect(Math.floor(hash(i * 13) * W), y, 1, 1);
      }
    }

    if (deco === 'edge') {
      // the world turns into a wireframe: you found the edge of the map
      const p = layerProgress(run.ship.y);
      ctx.globalAlpha = Math.min(0.7, 0.15 + p * 60);
      ctx.fillStyle = '#ff00ff';
      const grid = Math.round(80 / U);
      const off = Math.floor(this.camTop / U) % grid;
      for (let x = (this.cx % grid); x < W; x += grid) ctx.fillRect(x, 0, 1, H);
      for (let y = off; y < H; y += grid) ctx.fillRect(0, y, W, 1);
      ctx.globalAlpha = 1;
    }
  }

  private drawGround(run: Run) {
    // ship sprites are centred on their position, so the ground sits half a ship lower
    const gy = this.sy(0) + 7;
    if (gy > this.H + 80) return;
    const lp = run.save.upgrades['launchpad'] ?? 0;
    const tier = lp >= 9 ? 3 : lp >= 6 ? 2 : lp >= 3 ? 1 : 0;
    const ctx = this.ctx;
    const W = this.W;
    // two ranges of hills
    for (let x = 0; x < W; x++) {
      const wx = x - this.cx;
      const back = Math.round(22 + Math.sin(wx * 0.021 + 2) * 9 + Math.sin(wx * 0.057) * 4);
      ctx.fillStyle = '#3f7f57';
      ctx.fillRect(x, gy - back, 1, back);
      ctx.fillStyle = '#5c9e6a';
      ctx.fillRect(x, gy - back, 1, 1);
    }
    for (let x = 0; x < W; x++) {
      const wx = x - this.cx;
      const front = Math.round(10 + Math.sin(wx * 0.035) * 5 + Math.sin(wx * 0.11 + 1) * 2);
      ctx.fillStyle = '#5fae5a';
      ctx.fillRect(x, gy - front, 1, front);
      ctx.fillStyle = '#8fd06f';
      ctx.fillRect(x, gy - front, 1, 1);
      if (hash(x * 1.7) > 0.8) ctx.fillRect(x, gy - front - 1, 1, 1);
    }
    ctx.fillStyle = '#4e9a52';
    ctx.fillRect(0, gy, W, 3);
    ctx.fillStyle = '#6b4a32';
    ctx.fillRect(0, gy + 3, W, Math.max(0, this.H - gy));
    for (let x = 0; x < W; x += 3) {
      ctx.fillStyle = '#563b28';
      ctx.fillRect(x + (Math.floor(hash(x) * 3)), gy + 6 + Math.floor(hash(x * 3) * 10), 1, 1);
    }
    // launch pad (wider with better launchpad)
    const l = this.sx(-70 - tier * 12);
    const r = this.sx(70 + tier * 12);
    ctx.fillStyle = '#14121c';
    ctx.fillRect(l - 1, gy - 5, r - l + 2, 6);
    ctx.fillStyle = '#8f8ca0';
    ctx.fillRect(l, gy - 4, r - l, 4);
    ctx.fillStyle = '#565466';
    ctx.fillRect(l, gy - 1, r - l, 1);
    for (let x = l + 2; x < r - 2; x += 6) {
      ctx.fillStyle = '#ffd54a';
      ctx.fillRect(x, gy - 4, 3, 1);
    }
    const tower = towerSprite(tier);
    const tx = this.sx(-62) - 2;
    const ty = gy - 4 - tower.height;
    ctx.drawImage(tower, tx, ty);
    if (tier >= 1 && Math.floor(run.time * 2) % 2 === 0) {
      // blinking warning lamp
      ctx.fillStyle = '#ff6a4d';
      ctx.fillRect(tx + 1, ty + (tier >= 3 ? 4 : 1), 2, 1);
    }
    if (tier >= 2) {
      // catapult rails either side of the rocket
      const rh = 18 + (tier - 2) * 10;
      for (const side of [-1, 1]) {
        const rx = this.sx(side * 27);
        ctx.fillStyle = '#14121c';
        ctx.fillRect(rx - 1, gy - 4 - rh, 3, rh);
        ctx.fillStyle = '#8f8ca0';
        ctx.fillRect(rx, gy - 4 - rh, 1, rh);
        for (let k = 3; k < rh; k += 5) {
          const lit = tier >= 3 && Math.floor(run.time * 6 - k / 5) % 3 === 0;
          ctx.fillStyle = tier >= 3 ? (lit ? '#ffffff' : '#7fe7ff') : '#ffd54a';
          ctx.fillRect(rx - 1, gy - 4 - k, 3, 1);
        }
      }
    }
  }

  private drawFieldEdges() {
    const l = this.sx(-HALF_W) - this.shakeX;
    const r = this.sx(HALF_W) - this.shakeX;
    if (l <= 1) return;
    const ctx = this.ctx;
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#14121c';
    ctx.fillRect(0, 0, l, this.H);
    ctx.fillRect(r, 0, this.W - r, this.H);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#14121c';
    for (let y = (Math.floor(this.camTop / U) & 3); y < this.H; y += 4) {
      ctx.fillRect(l - 1, y, 1, 2);
      ctx.fillRect(r, y, 1, 2);
    }
  }

  // ───────────────────────── entities ─────────────────────────

  private drawShip(run: Run, skin: SkinDef) {
    const ctx = this.ctx;
    const sh = run.ship;
    if (sh.invuln > 0 && Math.floor(run.time * 20) % 2 === 0) return;
    const x = this.sx(sh.x);
    const y = this.sy(sh.y);
    const leanDir = sh.tilt > 0.35 ? 1 : sh.tilt < -0.35 ? -1 : 0;
    const spr = shipSprite(skin, leanDir, shipGear(run.save.upgrades));
    const bottom = y + Math.floor(spr.height / 2);

    // exhaust flame
    const burning = run.phase !== 'countdown' && (sh.thrusting || sh.nitroOn || sh.reserveT > 0 || sh.boosterT > 0);
    if (burning) {
      const cols = run.trailColors;
      const strong = sh.nitroOn || sh.reserveT > 0;
      const len = 3 + Math.floor(Math.random() * 3) + (strong ? 4 : 0);
      for (let i = 0; i < len; i++) {
        const c = strong && i < 2 ? '#ffffff' : cols[Math.min(cols.length - 1, Math.floor((i / len) * cols.length))];
        ctx.fillStyle = c;
        const w = i < len * 0.5 ? 3 : 1;
        ctx.fillRect(x - Math.floor(w / 2), bottom - 1 + i, w, 1);
      }
      if (strong) {
        ctx.fillStyle = '#8fd8ff';
        ctx.fillRect(x - 2, bottom, 1, 2);
        ctx.fillRect(x + 2, bottom, 1, 2);
      }
    }
    if (sh.boosterT > 0) {
      const b = boosterSprite(skin);
      for (const side of [-1, 1]) {
        const bx = x + side * 6;
        ctx.drawImage(b, bx - Math.floor(b.width / 2), y - 1);
        if (run.phase !== 'countdown') {
          ctx.fillStyle = Math.random() < 0.5 ? '#ffd54a' : '#ff9a3c';
          ctx.fillRect(bx - 1, y - 1 + b.height, 2, 2 + Math.floor(Math.random() * 3));
        }
      }
    }
    this.blit(spr, x, y);

    if (sh.shield > 0.5) {
      const r = 13;
      ctx.globalAlpha = 0.35 + 0.45 * (sh.shield / Math.max(1, sh.maxShield));
      ring(ctx, x, y, r, Math.floor(run.time * 8) % 2 ? '#8fd8ff' : '#4f8ee8');
      ctx.globalAlpha = 1;
    }
    if (!run.weaponsOn && run.phase !== 'countdown') drawText(ctx, 'WAFFEN AUS', x, y + 14, '#c2bfd0', { align: 'center' });
  }

  private drawEnemy(e: Enemy, time: number) {
    const x = this.sx(e.x);
    const y = this.sy(e.y);
    if (y < -80 || y > this.H + 80) return;
    const ctx = this.ctx;
    const spr = enemySprite(e.type, e.seed, time, e.rot, e.vx < 0);
    const flash = e.hitFlash > 0.5;

    if (e.type === 'meteor') {
      for (let i = 1; i < 9; i++) {
        ctx.fillStyle = i < 3 ? '#fff2a8' : i < 6 ? '#ff9a3c' : '#c23a3a';
        const w = i < 4 ? 3 : i < 7 ? 2 : 1;
        if (Math.random() < 0.85) ctx.fillRect(x - Math.floor(w / 2) + (Math.random() < 0.3 ? 1 : 0), y - 4 - i, w, 1);
      }
    }
    if (e.type === 'ghost') ctx.globalAlpha = 0.35 + 0.25 * Math.sin(time * 6);
    this.blit(spr, x, y, flash);
    ctx.globalAlpha = 1;

    if (e.type === 'plane') {
      const nose = e.vx < 0 ? x - Math.ceil(spr.width / 2) : x + Math.ceil(spr.width / 2) - 1;
      if (Math.floor(time * 30) % 2) {
        ctx.fillStyle = '#565466';
        ctx.fillRect(nose, y - 3, 1, 6);
      }
    } else if (e.type === 'jet' && Math.random() < 0.7) {
      const tail = e.vx < 0 ? x + Math.ceil(spr.width / 2) : x - Math.ceil(spr.width / 2) - 1;
      ctx.fillStyle = '#ff9a3c';
      ctx.fillRect(tail, y, 1, 1);
    } else if (e.type === 'eye') {
      const ox = Math.round(Math.sin(time * 0.9 + e.seed) * 4);
      disc(ctx, x + ox, y, 4, '#ff00cc');
      disc(ctx, x + ox, y, 2, '#14121c');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + ox - 1, y - 2, 1, 1);
    }

    if (e.hp < e.maxHp && (e.big || e.maxHp > 30)) {
      const w = Math.max(10, Math.round((e.r / U) * 1.4));
      const bx = x - Math.floor(w / 2);
      const by = y - Math.ceil(spr.height / 2) - 4;
      ctx.fillStyle = '#14121c';
      ctx.fillRect(bx - 1, by - 1, w + 2, 3);
      ctx.fillStyle = e.big ? '#ff9a3c' : '#ff6a4d';
      ctx.fillRect(bx, by, Math.round((w * Math.max(0, e.hp)) / e.maxHp), 1);
    }
  }

  private drawPickup(p: Pickup, time: number) {
    const x = this.sx(p.x);
    const y = this.sy(p.y);
    if (y < -30 || y > this.H + 30) return;
    const ctx = this.ctx;
    const bob = Math.round(Math.sin(time * 3 + p.t));
    switch (p.kind) {
      case 'ring': {
        const rx = Math.round(p.r / U);
        const spin = Math.floor(time * 10) % 2;
        ring(ctx, x, y + 1, rx, '#2c4f9e', 3);
        ring(ctx, x, y, rx, spin ? '#8fd8ff' : '#eeecf4', 3);
        ring(ctx, x, y, rx - 1, '#4f8ee8', 2);
        break;
      }
      case 'artifact': {
        const r = 7 + (Math.floor(time * 4) % 2);
        ring(ctx, x, y + bob, r, '#ffd54a');
        ring(ctx, x, y + bob, r + 2, '#b07a2e');
        if (p.id) this.blit(artifactSprite(p.id), x, y + bob);
        break;
      }
      default:
        this.blit(pickupSprite(p.kind, time, p.t), x, y + bob);
    }
  }

  private drawDebris(run: Run, skin: SkinDef) {
    const ctx = this.ctx;
    for (const d of run.debris) {
      const x = this.sx(d.x);
      const y = this.sy(d.y);
      if (Math.floor(d.life * 10) % 2 && d.life < 1) continue;
      if (d.kind === 'booster') this.blit(boosterSprite(skin), x, y);
      else {
        ctx.fillStyle = '#14121c';
        ctx.fillRect(x - 3, y - 6, 7, 12);
        ctx.fillStyle = '#c2bfd0';
        ctx.fillRect(x - 2, y - 5, 5, 10);
        ctx.fillStyle = '#8f8ca0';
        ctx.fillRect(x + 1, y - 5, 1, 10);
      }
    }
  }

  private line(x0: number, y0: number, x1: number, y1: number, w: number) {
    const ctx = this.ctx;
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 0;
      ctx.fillRect(Math.round(x0 + (x1 - x0) * t - (w - 1) / 2), Math.round(y0 + (y1 - y0) * t - (w - 1) / 2), w, w);
    }
  }

  private drawLaser(run: Run) {
    const t = run.laserTarget;
    if (!t || t.dead) return;
    const ctx = this.ctx;
    const x0 = this.sx(run.ship.x);
    const y0 = this.sy(run.ship.y) - 7;
    const x1 = this.sx(t.x);
    const y1 = this.sy(t.y);
    ctx.fillStyle = Math.floor(run.time * 30) % 2 ? '#ff7ad9' : '#b07ae6';
    this.line(x0, y0, x1, y1, 3);
    ctx.fillStyle = '#ffffff';
    this.line(x0, y0, x1, y1, 1);
  }

  private drawProjectiles(run: Run) {
    const ctx = this.ctx;
    for (const b of run.bullets) {
      const x = this.sx(b.x);
      const y = this.sy(b.y);
      if (b.enemy) {
        ctx.fillStyle = '#14121c';
        ctx.fillRect(x - 2, y - 1, 5, 3);
        ctx.fillRect(x - 1, y - 2, 3, 5);
        ctx.fillStyle = '#ff6a4d';
        ctx.fillRect(x - 1, y - 1, 3, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, 1, 1);
        continue;
      }
      const vx = b.vx;
      const vy = b.vy - run.ship.vy;
      const len = Math.hypot(vx, vy) || 1;
      const dx = vx / len;
      const dy = -vy / len;
      ctx.fillStyle = b.crit ? '#ffd54a' : '#8fd8ff';
      const w = b.crit ? 2 : 1;
      for (let i = 0; i < 4; i++) ctx.fillRect(Math.round(x - dx * i), Math.round(y - dy * i), w, w);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, 1, 1);
    }
    for (const m of run.missiles) {
      const x = this.sx(m.x);
      const y = this.sy(m.y);
      const vx = m.vx;
      const vy = m.vy - run.ship.vy;
      const len = Math.hypot(vx, vy) || 1;
      const dx = vx / len;
      const dy = -vy / len;
      ctx.fillStyle = '#eeecf4';
      ctx.fillRect(Math.round(x - dx), Math.round(y - dy), 1, 1);
      ctx.fillRect(Math.round(x - dx * 2), Math.round(y - dy * 2), 1, 1);
      ctx.fillStyle = '#ff6a4d';
      ctx.fillRect(x, y, 1, 1);
    }
  }

  private drawShocks(run: Run) {
    const ctx = this.ctx;
    for (const s of run.shocks) {
      const r = Math.round(s.r / U);
      ctx.globalAlpha = Math.max(0.2, 1 - s.t / 0.5);
      ring(ctx, this.sx(s.x), this.sy(s.y), r, '#ffffff');
      ring(ctx, this.sx(s.x), this.sy(s.y), r - 1, '#8fd8ff');
      if (r > 4) ring(ctx, this.sx(s.x), this.sy(s.y), r - 3, '#4f8ee8');
    }
    ctx.globalAlpha = 1;
  }

  private drawParticles(run: Run) {
    const ctx = this.ctx;
    for (const p of run.particles) {
      const a = p.life / p.max;
      ctx.globalAlpha = a > 0.55 ? 1 : a > 0.25 ? 0.6 : 0.3;
      ctx.fillStyle = p.color;
      const s = clamp(Math.round(p.size * 0.7), 1, 4);
      ctx.fillRect(this.sx(p.x) - (s >> 1), this.sy(p.y) - (s >> 1), s, s);
    }
    ctx.globalAlpha = 1;
  }

  private drawFloaters(run: Run) {
    const ctx = this.ctx;
    for (const f of run.floaters) {
      ctx.globalAlpha = f.life > 0.4 ? 1 : 0.5;
      drawText(ctx, f.text, this.sx(f.x), this.sy(f.y) - 3, f.color, { align: 'center' });
    }
    ctx.globalAlpha = 1;
  }

  // ───────────────────────── HUD ─────────────────────────

  private panel(x: number, y: number, w: number, h: number) {
    const ctx = this.ctx;
    ctx.fillStyle = '#14121c';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#2b2838';
    ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = '#565466';
    ctx.fillRect(x + 1, y + 1, w - 2, 1);
  }

  private bar(x: number, y: number, w: number, frac: number, color: string, label: string) {
    const ctx = this.ctx;
    ctx.fillStyle = '#14121c';
    ctx.fillRect(x - 1, y - 1, w + 2, 11);
    ctx.fillStyle = '#2b2838';
    ctx.fillRect(x, y, w, 9);
    const fw = Math.round(w * clamp(frac, 0, 1));
    ctx.fillStyle = color;
    ctx.fillRect(x, y, fw, 9);
    ctx.fillStyle = shadeHex(color, 0.7);
    ctx.fillRect(x, y + 7, fw, 2);
    ctx.fillStyle = shadeHex(color, 1.3);
    ctx.fillRect(x, y, fw, 1);
    drawText(ctx, label, x + 3, y + 1, '#ffffff');
  }

  /**
   * Small vertical tanks next to the fuel bar, one per rocket stage (bottom stage first):
   * spent = empty, burning = fill level + blinking frame, waiting = full.
   */
  private stagePips(x: number, y: number, stages: number, current: number, frac: number, time: number) {
    const ctx = this.ctx;
    for (let i = 0; i < stages; i++) {
      const px = x + i * 8;
      const n = i + 1;
      const color = STAGE_COLORS[i];
      const burning = n === current;
      ctx.fillStyle = burning && Math.floor(time * 4) % 2 === 0 ? '#ffffff' : '#14121c';
      ctx.fillRect(px - 1, y - 1, 8, 11);
      ctx.fillStyle = '#2b2838';
      ctx.fillRect(px, y, 6, 9);
      const fill = n < current ? 0 : burning ? Math.ceil(9 * clamp(frac, 0, 1)) : 9;
      if (fill > 0) {
        ctx.fillStyle = color;
        ctx.fillRect(px, y + 9 - fill, 6, fill);
        ctx.fillStyle = shadeHex(color, 1.3);
        ctx.fillRect(px, y + 9 - fill, 1, fill);
      }
      if (n < current) {
        // burnt-out stage: dim cross
        ctx.fillStyle = '#565466';
        for (let k = 0; k < 5; k++) {
          ctx.fillRect(px + 1 + k, y + 2 + k, 1, 1);
          ctx.fillRect(px + 5 - k, y + 2 + k, 1, 1);
        }
      }
    }
  }

  private drawHud(run: Run, save: SaveData) {
    const ctx = this.ctx;
    const sh = run.ship;
    const W = this.W;
    const H = this.H;

    // altitude panel
    this.panel(3, 3, 118, 44);
    drawText(ctx, fmtAlt(run.meters).toUpperCase(), 8, 7, '#ffffff', { scale: 2 });
    const L = LAYERS[run.layer];
    drawText(ctx, L.name, 8, 24, '#8fd8ff');
    this.blit(iconSprite('credit'), 12, 39);
    drawText(ctx, fmt(run.credits), 19, 36, '#ffd54a');
    this.blit(iconSprite('dust'), 62, 39);
    drawText(ctx, `${run.stardust}`, 68, 36, '#b07ae6');
    this.blit(iconSprite('crosshair'), 94, 39);
    drawText(ctx, `${run.kills}`, 101, 36, '#ff6a4d');
    drawText(ctx, `START #${save.stats.runs + 1}`, 6, 51, '#c2bfd0', { outline: '#14121c' });
    if (run.phase !== 'countdown') {
      const kmh = Math.max(0, Math.round(run.ship.vy * KMH_PER_UNIT));
      const col = run.ship.nitroOn || run.ship.reserveT > 0 ? '#8fd8ff' : this.rush > 0.6 ? '#ffd54a' : '#ffffff';
      drawText(ctx, `${fmt(kmh)} KM/H`, 124, 7, col, { outline: '#14121c' });
    }
    if (run.endless) {
      drawText(ctx, `ENDLOS ${fmtAlt(run.endlessMeters).toUpperCase()} · SEKTOR ${run.sector + 1}`, 6, 61, '#ff6bff', { outline: '#14121c' });
    }

    // bars, bottom center
    const bw = Math.min(150, W - 16);
    const bx = Math.floor((W - bw) / 2);
    let by = H - 14;
    const bar = (frac: number, color: string, label: string) => {
      this.bar(bx, by, bw, frac, color, label);
      by -= 13;
    };
    bar(sh.hp / sh.maxHp, '#c23a3a', `HÜLLE ${Math.ceil(sh.hp)}/${Math.round(sh.maxHp)}`);
    if (sh.maxShield > 0) bar(sh.shield / sh.maxShield, '#4f8ee8', `SCHILD ${Math.ceil(sh.shield)}`);
    const stages = run.stats.stage2Fuel > 0 ? 2 : 1;
    if (stages > 1) this.stagePips(bx + bw + 4, by, stages, sh.stage, sh.fuel / sh.maxFuel, run.time);
    bar(
      sh.fuel / sh.maxFuel,
      STAGE_COLORS[sh.stage - 1],
      `${stages > 1 ? `STUFE ${sh.stage}/${stages}` : 'TREIBSTOFF'} ${sh.fuel.toFixed(1)}S`,
    );
    if (sh.maxNitro > 0) bar(sh.nitro / sh.maxNitro, sh.nitroOn ? '#8fd8ff' : '#2c4f9e', `NITRO [LEER] ${sh.nitro.toFixed(1)}S`);
    if (sh.boosterT > 0) bar(sh.boosterT / Math.max(0.01, run.stats.boosterTime), '#b07a2e', 'BOOSTER');

    // ability charges & combo, just above the bars
    let ax = bx;
    const ay = by + 1;
    if (run.stats.reserveCharges > 0) {
      drawText(ctx, 'W', ax, ay, '#ffd54a');
      ax += 7;
      for (let i = 0; i < run.stats.reserveCharges; i++) {
        const on = i < sh.reserveLeft;
        const burning = i === sh.reserveLeft && sh.reserveT > 0;
        ctx.fillStyle = '#14121c';
        ctx.fillRect(ax, ay, 5, 7);
        ctx.fillStyle = on ? '#ff6a4d' : '#565466';
        ctx.fillRect(ax + 1, ay + 1, 3, 5);
        if (burning) {
          const f = Math.ceil(5 * clamp(sh.reserveT / Math.max(0.01, run.stats.reserveDur), 0, 1));
          ctx.fillStyle = '#ffd54a';
          ctx.fillRect(ax + 1, ay + 6 - f, 3, f);
        }
        ax += 6;
      }
      ax += 4;
    }
    if (run.stats.shockCharges > 0) {
      drawText(ctx, 'E', ax, ay, '#8fd8ff');
      ax += 7;
      for (let i = 0; i < run.stats.shockCharges; i++) {
        ring(ctx, ax + 3, ay + 3, 3, i < sh.shockLeft ? '#8fd8ff' : '#565466');
        ax += 8;
      }
    }
    if (run.combo >= 2) {
      const txt = `COMBO ${run.combo}  +${Math.round((run.comboMul - 1) * 100)}%`;
      drawText(ctx, txt, bx + bw, ay, run.combo >= 10 ? '#ff9a3c' : '#ffd54a', { align: 'right' });
      const frac = clamp(run.comboT / run.stats.comboWindow, 0, 1);
      ctx.fillStyle = '#ff9a3c';
      ctx.fillRect(bx + bw - textWidth(txt), ay + 8, Math.round(textWidth(txt) * frac), 1);
    }

    // altimeter ladder on the right
    const lx = W - 6;
    const top = 12;
    const bottom = H - 22;
    const LH = bottom - top;
    ctx.fillStyle = '#14121c';
    ctx.fillRect(lx - 2, top - 2, 4, LH + 4);
    ctx.fillStyle = '#2b2838';
    ctx.fillRect(lx - 1, top - 1, 2, LH + 2);
    const showNames = W >= 400;
    for (let i = 0; i < LAYERS.length; i++) {
      const yy = Math.round(bottom - (i / LAYERS.length) * LH);
      const known = save.stats.maxLayer >= i || run.maxLayer >= i;
      ctx.fillStyle = known ? '#c2bfd0' : '#565466';
      ctx.fillRect(lx - 4, yy, 8, 1);
      if (showNames) {
        const name = known ? LAYERS[i].name : '???';
        drawText(ctx, name, lx - 7, yy - 8, known ? '#c2bfd0' : '#565466', { align: 'right' });
      }
    }
    const rec = Math.round(bottom - ladderPos(save.stats.bestAlt) * LH);
    ctx.fillStyle = '#ffd54a';
    ctx.fillRect(lx - 5, rec, 10, 1);
    const cur = Math.round(bottom - ladderPos(sh.y) * LH);
    ctx.fillStyle = '#14121c';
    ctx.fillRect(lx - 9, cur - 3, 5, 7);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) ctx.fillRect(lx - 8 + i, cur - 2 + i, 3 - i, 5 - i * 2);

    if (run.phase === 'countdown') this.drawLaunchMeter(run, save);

    if (run.banner) {
      const b = run.banner;
      const visible = b.t > 0.15 || Math.floor(b.t * 20) % 2 === 0;
      if (visible) {
        const by2 = Math.round(H * 0.2);
        drawText(ctx, b.title, this.cx, by2, b.color, { scale: 2, align: 'center', outline: '#14121c' });
        drawText(ctx, b.sub, this.cx, by2 + 19, '#ffffff', { align: 'center', outline: '#14121c' });
      }
    }

    // control hints during the first flights
    if (save.stats.runs < 4 && run.phase === 'flight' && run.phaseT < 7) {
      const parts = ['A/D LENKEN', 'S SCHUB AUS'];
      if (run.stats.nitroFuel > 0) parts.push('LEERTASTE NITRO');
      if (run.stats.reserveCharges > 0) parts.push('W RESERVE');
      if (run.stats.shockCharges > 0) parts.push('E SCHOCKWELLE');
      parts.push('F WAFFEN');
      this.wrapCenter(parts, Math.round(H * 0.6), '#ffffff');
    }

    if (run.paused) {
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = '#14121c';
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      drawText(ctx, 'PAUSE', this.cx, Math.round(H / 2) - 20, '#ffffff', { scale: 3, align: 'center' });
      drawText(ctx, 'P / ESC WEITER   Q FLUG ABBRECHEN', this.cx, Math.round(H / 2) + 6, '#c2bfd0', { align: 'center' });
    }
  }

  /** Centered text made of parts joined with " · ", wrapped to the screen width. */
  private wrapCenter(parts: string[], y: number, color: string) {
    const lines: string[] = [];
    let cur = '';
    for (const p of parts) {
      const next = cur ? `${cur} · ${p}` : p;
      if (textWidth(next) > this.W - 20 && cur) {
        lines.push(cur);
        cur = p;
      } else cur = next;
    }
    if (cur) lines.push(cur);
    lines.forEach((l, i) => drawText(this.ctx, l, this.cx, y + i * 10, color, { align: 'center', outline: '#14121c' }));
  }

  private drawLaunchMeter(run: Run, save: SaveData) {
    const ctx = this.ctx;
    const w = Math.min(160, this.W - 30);
    const h = 9;
    const x = this.cx - Math.floor(w / 2);
    const y = Math.round(this.H * 0.4);
    const t = run.phaseT;
    const counting = t < 1.1;
    const label = t < 0.4 ? '3' : t < 0.75 ? '2' : counting ? '1' : 'ZÜNDEN!';
    drawText(ctx, label, this.cx, y - 26, counting ? '#ffffff' : '#ffd54a', { scale: counting ? 3 : 2, align: 'center', outline: '#14121c' });

    ctx.fillStyle = '#14121c';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    // stepped zones: the closer to the sweet spot, the warmer
    const seg = 8;
    for (let sx = 0; sx < w; sx += seg) {
      const c = (sx + seg / 2) / w;
      const d = Math.abs(c - PERFECT_CENTER);
      ctx.fillStyle = d < 0.12 ? '#ffd54a' : d < 0.3 ? '#ff9a3c' : d < 0.5 ? '#ff6a4d' : '#c23a3a';
      ctx.fillRect(x + sx, y, Math.min(seg, w - sx), h);
    }
    const win = run.stats.perfectWindow;
    const gx = Math.round(x + w * (PERFECT_CENTER - win));
    const gw = Math.max(2, Math.round(w * win * 2));
    ctx.fillStyle = '#2f8f4e';
    ctx.fillRect(gx, y, gw, h);
    ctx.fillStyle = '#6fd36f';
    ctx.fillRect(gx, y, gw, 2);
    drawText(ctx, 'PERFEKT', Math.round(x + w * PERFECT_CENTER), y + h + 4, '#6fd36f', { align: 'center' });

    if (!counting) {
      const nx = Math.round(x + w * run.charge);
      ctx.fillStyle = '#14121c';
      ctx.fillRect(nx - 2, y - 5, 5, h + 10);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(nx - 1, y - 4, 3, h + 8);
      drawText(ctx, 'LEERTASTE ODER KLICK', this.cx, y + h + 15, '#ffffff', { align: 'center', outline: '#14121c' });
      const sk = run.skipFor(run.charge, Math.abs(run.charge - PERFECT_CENTER) <= run.stats.perfectWindow);
      let ty = y + h + 26;
      if (sk > 120) {
        drawText(ctx, `KATAPULT BIS ${fmtAlt(unitsToMeters(sk)).toUpperCase()}`, this.cx, ty, '#7fe7ff', { align: 'center', outline: '#14121c' });
        ty += 11;
      }
      if (save.stats.runs < 6) drawText(ctx, 'TIPP: DIE HINDERNISSE FLIEGEN SCHON - TIME DEINEN START', this.cx, ty, '#c2bfd0', { align: 'center', outline: '#14121c' });
    }
  }
}

