// Own 5×7 bitmap font for everything drawn on the game canvas.
// Upper case only (lower case is mapped up), plus German umlauts and a few symbols.

const G: Record<string, string> = {
  A: '.###./#...#/#...#/#####/#...#/#...#/#...#',
  B: '####./#...#/#...#/####./#...#/#...#/####.',
  C: '.###./#...#/#..../#..../#..../#...#/.###.',
  D: '####./#...#/#...#/#...#/#...#/#...#/####.',
  E: '#####/#..../#..../####./#..../#..../#####',
  F: '#####/#..../#..../####./#..../#..../#....',
  G: '.###./#...#/#..../#.###/#...#/#...#/.####',
  H: '#...#/#...#/#...#/#####/#...#/#...#/#...#',
  I: '###/.#./.#./.#./.#./.#./###',
  J: '..###/...#./...#./...#./#..#./#..#./.##..',
  K: '#...#/#..#./#.#../##.../#.#../#..#./#...#',
  L: '#..../#..../#..../#..../#..../#..../#####',
  M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#',
  N: '#...#/##..#/#.#.#/#..##/#...#/#...#/#...#',
  O: '.###./#...#/#...#/#...#/#...#/#...#/.###.',
  P: '####./#...#/#...#/####./#..../#..../#....',
  Q: '.###./#...#/#...#/#...#/#.#.#/#..#./.##.#',
  R: '####./#...#/#...#/####./#.#../#..#./#...#',
  S: '.####/#..../#..../.###./....#/....#/####.',
  T: '#####/..#../..#../..#../..#../..#../..#..',
  U: '#...#/#...#/#...#/#...#/#...#/#...#/.###.',
  V: '#...#/#...#/#...#/#...#/#...#/.#.#./..#..',
  W: '#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#',
  X: '#...#/#...#/.#.#./..#../.#.#./#...#/#...#',
  Y: '#...#/#...#/.#.#./..#../..#../..#../..#..',
  Z: '#####/....#/...#./..#../.#.../#..../#####',
  Ä: '.#.#./...../.###./#...#/#####/#...#/#...#',
  Ö: '.#.#./...../.###./#...#/#...#/#...#/.###.',
  Ü: '.#.#./...../#...#/#...#/#...#/#...#/.###.',
  ß: '.##../#..#./#..#./#.##./#...#/#...#/#.##.',
  '0': '.###./#...#/#..##/#.#.#/##..#/#...#/.###.',
  '1': '.#./##./.#./.#./.#./.#./###',
  '2': '.###./#...#/....#/...#./..#../.#.../#####',
  '3': '####./....#/....#/.###./....#/....#/####.',
  '4': '...#./..##./.#.#./#..#./#####/...#./...#.',
  '5': '#####/#..../####./....#/....#/#...#/.###.',
  '6': '.###./#..../#..../####./#...#/#...#/.###.',
  '7': '#####/....#/...#./..#../.#.../.#.../.#...',
  '8': '.###./#...#/#...#/.###./#...#/#...#/.###.',
  '9': '.###./#...#/#...#/.####/....#/....#/.###.',
  '.': './././././.#',
  ',': '../../../../../.#/#.',
  ':': './././#/./#/.',
  ';': '../../../.#/../.#/#.',
  '!': '#/#/#/#/#/./#',
  '?': '.###./#...#/....#/...#./..#../...../..#..',
  '-': '.../.../.../###/.../.../...',
  '+': '...../..#../..#../#####/..#../..#../.....',
  '/': '....#/...#./...#./..#../.#.../.#.../#....',
  '%': '##..#/##..#/...#./..#../.#.../#..##/#..##',
  '(': '.#/#./#./#./#./#./.#',
  ')': '#./.#/.#/.#/.#/.#/#.',
  '[': '##/#./#./#./#./#./##',
  ']': '##/.#/.#/.#/.#/.#/##',
  "'": '#/#/./././././.',
  '"': '#.#/#.#/.../.../.../.../...',
  '=': '...../...../#####/...../#####/...../.....',
  '<': '...#/..#./.#../#.../.#../..#./...#',
  '>': '#.../.#../..#./...#/..#./.#../#...',
  '×': '...../...../#...#/.#.#./..#../.#.#./#...#',
  '·': './././#/././.',
  '*': '...../#.#.#/.###./#####/.###./#.#.#/.....',
  '|': '#/#/#/#/#/#/#',
  '_': '...../...../...../...../...../...../#####',
  '↓': '..#../..#../..#../..#../#.#.#/.###./..#..',
  '↑': '..#../.###./#.#.#/..#../..#../..#../..#..',
  '→': '...../..#../...#./#####/...#./..#../.....',
  '▶': '#.../##../###./####/###./##../#...',
  '#': '.#.#./#####/.#.#./.#.#./.#.#./#####/.#.#.',
};

const ALIAS: Record<string, string> = { '„': '"', '“': '"', '”': '"', '‘': "'", '’': "'", '–': '-', '—': '-', '…': '.', '&': '+' };

interface Glyph {
  w: number;
  rows: boolean[][];
}

const glyphs = new Map<string, Glyph>();
for (const [ch, def] of Object.entries(G)) {
  const rows = def.split('/').map((r) => [...r].map((c) => c === '#'));
  glyphs.set(ch, { w: Math.max(...rows.map((r) => r.length)), rows });
}

export const FONT_H = 7;
const SPACE_W = 3;

function glyphFor(ch: string): Glyph | null {
  if (ch === ' ') return null;
  let c = ALIAS[ch] ?? (glyphs.has(ch) ? ch : ch.toUpperCase());
  if (!glyphs.has(c)) c = ALIAS[c] ?? '?';
  return glyphs.get(c) ?? glyphs.get('?')!;
}

export function textWidth(text: string, scale = 1): number {
  let w = 0;
  for (const ch of text) {
    const g = glyphFor(ch);
    w += (g ? g.w : SPACE_W) + 1;
  }
  return Math.max(0, w - 1) * scale;
}

// One atlas per colour so text is a handful of drawImage calls.
const ATLAS_ORDER = [...glyphs.keys()];
const atlasCache = new Map<string, HTMLCanvasElement>();
const atlasX = new Map<string, number>();
{
  let x = 0;
  for (const k of ATLAS_ORDER) {
    atlasX.set(k, x);
    x += glyphs.get(k)!.w + 1;
  }
}

function atlas(color: string): HTMLCanvasElement {
  let c = atlasCache.get(color);
  if (c) return c;
  c = document.createElement('canvas');
  let w = 0;
  for (const k of ATLAS_ORDER) w += glyphs.get(k)!.w + 1;
  c.width = w;
  c.height = FONT_H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color;
  for (const k of ATLAS_ORDER) {
    const g = glyphs.get(k)!;
    const ox = atlasX.get(k)!;
    g.rows.forEach((row, y) => row.forEach((on, x) => on && ctx.fillRect(ox + x, y, 1, 1)));
  }
  atlasCache.set(color, c);
  return c;
}

export interface TextOpts {
  scale?: number;
  align?: 'left' | 'center' | 'right';
  /** Drop shadow colour (1 px down-right), or null for none. */
  shadow?: string | null;
  /** Full 1 px outline instead of a drop shadow. */
  outline?: string;
}

function keyOf(ch: string): string {
  if (ch === ' ') return ' ';
  let c = ALIAS[ch] ?? (glyphs.has(ch) ? ch : ch.toUpperCase());
  if (!glyphs.has(c)) c = ALIAS[c] ?? '?';
  return glyphs.has(c) ? c : '?';
}

function drawRaw(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, scale: number) {
  const a = atlas(color);
  let cx = x;
  for (const ch of text) {
    const k = keyOf(ch);
    if (k === ' ') {
      cx += (SPACE_W + 1) * scale;
      continue;
    }
    const g = glyphs.get(k)!;
    ctx.drawImage(a, atlasX.get(k)!, 0, g.w, FONT_H, cx, y, g.w * scale, FONT_H * scale);
    cx += (g.w + 1) * scale;
  }
}

/** Draw pixel text. (x, y) is the top-left (or top-center / top-right by align). */
export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, opts: TextOpts = {}) {
  const scale = opts.scale ?? 1;
  const w = textWidth(text, scale);
  const x0 = Math.round(opts.align === 'center' ? x - w / 2 : opts.align === 'right' ? x - w : x);
  const y0 = Math.round(y);
  if (opts.outline) {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) drawRaw(ctx, text, x0 + dx * scale, y0 + dy * scale, opts.outline, scale);
  } else if (opts.shadow !== null) {
    drawRaw(ctx, text, x0 + scale, y0 + scale, opts.shadow ?? '#14121c', scale);
  }
  drawRaw(ctx, text, x0, y0, color, scale);
}
