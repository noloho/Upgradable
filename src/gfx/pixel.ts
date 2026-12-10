// Pixel-art toolkit: a fixed palette, sprites defined as character grids,
// automatic 1px outlines and a few raster helpers for procedural shapes.
// Everything renders without anti-aliasing so it stays crisp when scaled up.

/** The game's palette. One character = one colour in sprite grids. '.' is transparent. */
export const PAL: Record<string, string> = {
  K: '#14121c', // outline
  k: '#2b2838',
  g: '#565466',
  G: '#8f8ca0',
  w: '#c2bfd0',
  W: '#eeecf4',
  R: '#c23a3a',
  r: '#ff6a4d',
  O: '#ff9a3c',
  Y: '#ffd54a',
  y: '#fff2a8',
  d: '#b07a2e',
  D: '#6b4a32',
  S: '#e3c08a',
  B: '#2c4f9e',
  b: '#4f8ee8',
  c: '#8fd8ff',
  N: '#1b2a52',
  V: '#6b3fa0',
  v: '#b07ae6',
  P: '#ff7ad9',
  E: '#2f8f4e',
  e: '#6fd36f',
};

export interface SpriteOpts {
  /** Extra / overriding colour mapping. */
  pal?: Record<string, string>;
  /** Outline colour, or false for none. Default: palette K. */
  outline?: string | false;
  /** Mirror horizontally. */
  flip?: boolean;
}

export type Sprite = HTMLCanvasElement;

/** Build a sprite canvas from rows like ['..RR..', '.RWWR.']. */
export function sprite(rows: string[], opts: SpriteOpts = {}): Sprite {
  const pal = opts.pal ? { ...PAL, ...opts.pal } : PAL;
  const outline = opts.outline === undefined ? PAL.K : opts.outline;
  const w0 = Math.max(...rows.map((r) => r.length));
  const h0 = rows.length;
  const pad = outline ? 1 : 0;
  const w = w0 + pad * 2;
  const h = h0 + pad * 2;
  const grid: (string | null)[][] = Array.from({ length: h }, () => Array<string | null>(w).fill(null));
  for (let y = 0; y < h0; y++) {
    for (let x = 0; x < w0; x++) {
      const ch = rows[y][opts.flip ? w0 - 1 - x : x] ?? '.';
      if (ch === '.' || ch === ' ') continue;
      const col = pal[ch];
      if (col) grid[y + pad][x + pad] = col;
    }
  }
  if (outline) {
    const filled = grid.map((r) => r.map((c) => c !== null));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (filled[y][x]) continue;
        const n = (yy: number, xx: number) => yy >= 0 && yy < h && xx >= 0 && xx < w && filled[yy][xx];
        if (n(y - 1, x) || n(y + 1, x) || n(y, x - 1) || n(y, x + 1)) grid[y][x] = outline;
      }
  }
  return fromGrid(grid);
}

export function fromGrid(grid: (string | null)[][]): Sprite {
  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const col = grid[y][x];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  return c;
}

/** Add a 1px outline around an existing grid (used by procedural sprites). */
export function outlined(grid: (string | null)[][], color = PAL.K): (string | null)[][] {
  const h = grid.length + 2;
  const w = (grid[0]?.length ?? 0) + 2;
  const out: (string | null)[][] = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => grid[y - 1]?.[x - 1] ?? null));
  const filled = out.map((r) => r.map((c) => c !== null));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (filled[y][x]) continue;
      const n = (yy: number, xx: number) => yy >= 0 && yy < h && xx >= 0 && xx < w && filled[yy][xx];
      if (n(y - 1, x) || n(y + 1, x) || n(y, x - 1) || n(y, x + 1)) out[y][x] = color;
    }
  return out;
}

export function emptyGrid(w: number, h: number): (string | null)[][] {
  return Array.from({ length: h }, () => Array<string | null>(w).fill(null));
}

/** Deterministic pseudo random in [0,1). */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Lumpy, shaded rock (light from the top-left). */
export function rockGrid(seed: number, r: number, light: string, mid: string, dark: string): (string | null)[][] {
  const size = r * 2 + 1;
  const g = emptyGrid(size, size);
  const bumps = 6 + Math.floor(hash(seed) * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = x - r;
      const dy = y - r;
      const a = Math.atan2(dy, dx);
      let rr = r * 0.82;
      for (let i = 0; i < 3; i++) rr += Math.sin(a * (i + 2) + hash(seed + i) * 6.28) * r * 0.08 * (1 + hash(seed * 3 + i));
      rr += Math.sin(a * bumps) * r * 0.04;
      const d = Math.hypot(dx, dy);
      if (d > rr) continue;
      const shade = (-dx - dy) / (r * 1.4) + (hash(seed * 7 + x * 13 + y * 7) - 0.5) * 0.25;
      g[y][x] = shade > 0.35 ? light : shade < -0.3 ? dark : mid;
    }
  // a couple of craters
  for (let i = 0; i < 2 + Math.floor(r / 6); i++) {
    const cx = Math.round(r + (hash(seed + i * 9) - 0.5) * r);
    const cy = Math.round(r + (hash(seed + i * 5) - 0.5) * r);
    const cr = Math.max(1, Math.round(r * (0.12 + hash(seed + i) * 0.12)));
    for (let y = -cr; y <= cr; y++)
      for (let x = -cr; x <= cr; x++) {
        if (x * x + y * y > cr * cr) continue;
        const px = cx + x;
        const py = cy + y;
        if (g[py]?.[px]) g[py][px] = x + y < 0 ? dark : mid;
      }
  }
  return g;
}

/** Puffy 2-tone cloud. */
export function cloudGrid(seed: number, w: number): (string | null)[][] {
  const h = Math.round(w * 0.5);
  const g = emptyGrid(w, h);
  const puffs = 3 + Math.floor(hash(seed) * 3);
  const circles: Array<[number, number, number]> = [];
  for (let i = 0; i < puffs; i++) {
    const t = (i + 0.5) / puffs;
    const r = h * (0.32 + hash(seed + i * 3) * 0.2) * (1 - Math.abs(t - 0.5) * 0.8);
    circles.push([w * (0.12 + t * 0.76), h - r - 1, r]);
  }
  circles.push([w * 0.5, h * 0.72, h * 0.28]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      for (const [cx, cy, r] of circles) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) {
          g[y][x] = y > h * 0.72 || (x - cx) + (y - cy) > r * 0.9 ? PAL.w : PAL.W;
          break;
        }
      }
    }
  return g;
}

/** Filled pixel disc into a 2d context (integer coordinates, no AA). */
export function disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.fillStyle = color;
  const r2 = r * r;
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(Math.max(0, r2 - y * y)));
    ctx.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2 + 1, 1);
  }
}

/** 1px pixel ring. */
export function ring(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, ry = r) {
  ctx.fillStyle = color;
  const steps = Math.max(16, Math.round(r * 6));
  let lx = -9999;
  let ly = -9999;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const x = Math.round(cx + Math.cos(a) * r);
    const y = Math.round(cy + Math.sin(a) * ry);
    if (x !== lx || y !== ly) ctx.fillRect(x, y, 1, 1);
    lx = x;
    ly = y;
  }
}

export function shadeHex(hex: string, f: number): string {
  const h = hex.replace('#', '');
  const ch = (i: number) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * f)));
  return `#${[ch(0), ch(2), ch(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
