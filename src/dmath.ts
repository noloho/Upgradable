// Deterministic math for the flight simulation.
//
// The server replays every flight to compute the score itself. That only works if browser and server get
// bit-identical results. Math.sin, Math.pow & co. are allowed to differ slightly between JavaScript engines
// (Chrome, Firefox, Safari, Deno), so the simulation uses these versions instead: they are built only from
// + − × ÷ and Math.sqrt / Math.round / Math.floor, which IEEE 754 defines exactly. Accuracy is ~1e-15.
// A small seeded random generator lives here too.

const LN2_HI = 6.93147180369123816490e-1;
const LN2_LO = 1.90821492927058770002e-10;
const LN2 = 0.6931471805599453;
const LN10 = 2.302585092994046;
const PIO2_HI = 1.57079632673412561417e0;
const PIO2_LO = 6.07710050650619224932e-11;
const INV_PIO2 = 0.6366197723675814;
const PI = 3.141592653589793;
const PIO2 = 1.5707963267948966;

/** 2^k for k = -1022 … 1023, built by exact doubling/halving. */
const POW2: number[] = (() => {
  const t: number[] = new Array(2046);
  t[1022] = 1;
  for (let k = 1; k <= 1023; k++) t[1022 + k] = t[1022 + k - 1] * 2;
  for (let k = 1; k <= 1022; k++) t[1022 - k] = t[1022 - k + 1] * 0.5;
  return t;
})();
function pow2(k: number): number {
  if (k > 1023) return Infinity;
  if (k < -1022) return 0;
  return POW2[k + 1022];
}

function sinK(x: number): number {
  const z = x * x;
  return x + x * z * (-1.66666666666666324348e-1 + z * (8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 +
    z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10)))));
}
function cosK(x: number): number {
  const z = x * x;
  return 1 - 0.5 * z + z * z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 +
    z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 + z * -1.13596475577881948265e-11)))));
}

export function sin(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  const n = Math.round(x * INV_PIO2);
  const r = x - n * PIO2_HI - n * PIO2_LO;
  switch (((n % 4) + 4) % 4) {
    case 0: return sinK(r);
    case 1: return cosK(r);
    case 2: return -sinK(r);
    default: return -cosK(r);
  }
}

export function cos(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  const n = Math.round(x * INV_PIO2);
  const r = x - n * PIO2_HI - n * PIO2_LO;
  switch (((n % 4) + 4) % 4) {
    case 0: return cosK(r);
    case 1: return -sinK(r);
    case 2: return -cosK(r);
    default: return sinK(r);
  }
}

/** atan for |x| ≤ 1: two half-angle steps, then the series. */
function atanSmall(x: number): number {
  let y = x / (1 + Math.sqrt(1 + x * x));
  y = y / (1 + Math.sqrt(1 + y * y)); // |y| ≤ tan(π/16) ≈ 0.199
  const z = y * y;
  let s = 0;
  for (let k = 23; k >= 3; k -= 2) s = z * (1 / k - s);
  return 4 * (y - y * s);
}

export function atan(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x > 1) return PIO2 - atanSmall(1 / x);
  if (x < -1) return -PIO2 - atanSmall(1 / x);
  return atanSmall(x);
}

export function atan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (x === 0) return y > 0 ? PIO2 : y < 0 ? -PIO2 : 0;
  const a = atan(y / x);
  if (x > 0) return a;
  return y >= 0 ? a + PI : a - PI;
}

export function exp(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x > 709.7) return Infinity;
  if (x < -745) return 0;
  const k = Math.round(x / LN2);
  const r = x - k * LN2_HI - k * LN2_LO; // |r| ≤ 0.35
  let s = 1;
  for (let n = 16; n >= 1; n--) s = 1 + (r * s) / n;
  // split the scale so that results near the subnormal range still come out right
  return k < -1000 ? s * pow2(k + 500) * pow2(-500) : s * pow2(k);
}

export function log(x: number): number {
  if (Number.isNaN(x) || x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (x === Infinity) return Infinity;
  // x = m · 2^e with m in [√½, √2)
  let e = 0;
  let m = x;
  if (m < 1e-300) {
    m *= pow2(1000);
    e -= 1000;
  }
  let lo = -1022;
  let hi = 1023;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pow2(mid) <= m) lo = mid;
    else hi = mid - 1;
  }
  m = m / pow2(lo);
  e += lo;
  if (m > 1.4142135623730951) {
    m *= 0.5;
    e += 1;
  }
  const s = (m - 1) / (m + 1); // |s| ≤ 0.172
  const z = s * s;
  let t = 0;
  for (let k = 27; k >= 3; k -= 2) t = z * (1 / k + t);
  const lm = 2 * (s + s * t);
  return e * LN2_HI + (e * LN2_LO + lm);
}

export function log10(x: number): number {
  return log(x) / LN10;
}

export function pow(a: number, b: number): number {
  if (b === 0) return 1;
  if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
  if (Number.isInteger(b) && Math.abs(b) <= 1024) {
    let r = 1;
    let base = a;
    let n = Math.abs(b);
    while (n > 0) {
      if (n & 1) r *= base;
      base *= base;
      n = Math.floor(n / 2);
    }
    return b < 0 ? 1 / r : r;
  }
  if (a === 0) return b > 0 ? 0 : Infinity;
  if (a < 0) return NaN;
  return exp(b * log(a));
}

export function hypot(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

export const sq = (x: number) => x * x;

// ───────────────────────── seeded random ─────────────────────────

/** sfc32: small fast counter generator, 32-bit integer math only (identical everywhere). */
export function seededRandom(seed: string): () => number {
  // derive four 32-bit words from the seed string (FNV-1a variants)
  const words = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b].map((h) => {
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
    return h >>> 0;
  });
  let [a, b, c, d] = words;
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 15; i++) next();
  return next;
}
