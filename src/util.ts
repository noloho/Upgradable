// Small shared helpers: math, random, formatting.

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/**
 * Source of randomness for game rules. Normally Math.random; a flight swaps in its own seeded generator
 * while it simulates, so the server can replay it exactly (see Run and dmath.ts).
 */
let rnd: () => number = Math.random;
/** Use `fn` as the random source; returns the previous one (restore it afterwards). */
export function useRandom(fn: () => number): () => number {
  const prev = rnd;
  rnd = fn;
  return prev;
}
export const random = () => rnd();
export const rand = (lo: number, hi: number) => lo + rnd() * (hi - lo);
export const randInt = (lo: number, hi: number) => Math.floor(rand(lo, hi + 1));
export const chance = (p: number) => rnd() < p;
export const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)];

/** Weighted random pick. */
export function weighted<T>(items: readonly T[], weight: (t: T) => number): T {
  let total = 0;
  for (const it of items) total += weight(it);
  let r = rnd() * total;
  for (const it of items) {
    r -= weight(it);
    if (r <= 0) return it;
  }
  return items[items.length - 1];
}

const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
/** 1234 -> "1.23K" */
export function fmt(n: number): string {
  if (!isFinite(n)) return '∞';
  const neg = n < 0;
  n = Math.abs(n);
  if (n < 1000) return (neg ? '-' : '') + (n < 10 && n % 1 !== 0 ? n.toFixed(1) : Math.floor(n).toString());
  // exact below 100K (e.g. 5.996 instead of a rounded "6.00K" that looks like enough for a 6.000 price)
  if (n < 100_000) return (neg ? '-' : '') + Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  let i = 0;
  while (n >= 1000 && i < SUFFIX.length - 1) {
    n /= 1000;
    i++;
  }
  // always round down, so a shown amount is never more than you actually have
  const d = n >= 100 ? 0 : n >= 10 ? 1 : 2;
  const s = (Math.floor(n * 10 ** d) / 10 ** d).toFixed(d);
  return (neg ? '-' : '') + s + SUFFIX[i];
}

export function fmtAlt(meters: number): string {
  if (meters < 1000) return `${Math.floor(meters)} m`;
  const km = meters / 1000;
  if (km < 100) return `${km.toFixed(2)} km`;
  return `${fmt(km)} km`;
}

export function pct(v: number, digits = 0): string {
  return `${(v * 100).toFixed(digits)}%`;
}

export function hexToRgb(hex: string): [number, number, number] {
  if (hex.startsWith('rgb')) {
    const [r, g, b] = hex.replace(/[^\d,]/g, '').split(',').map(Number);
    return [r, g, b];
  }
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function mixColor(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const r = Math.round(lerp(r1, r2, t));
  const g = Math.round(lerp(g1, g2, t));
  const bl = Math.round(lerp(b1, b2, t));
  return `rgb(${r},${g},${bl})`;
}
