// Reserve rockets: one upgrade, three ways to split the same tank.
// The player picks the mode in the workshop; the level decides how much is in the tank.
//
// Rough "extra climb" per mode (drag-limited, so height ~ burn time x sqrt(power)) is kept
// about equal; the modes differ in feel: many short punches that ram through small enemies,
// two medium burns, or one long burn you only have to fire once.

export type ReserveMode = 'salvo' | 'twin' | 'long';

export interface ReserveSpec {
  charges: number;
  /** Burn time per charge, seconds. */
  dur: number;
  /** Thrust multiplier (x main engine thrust) while burning. */
  power: number;
  /** Ram through small enemies and shrug off big ones while burning. */
  ram: boolean;
}

export const RESERVE_MODES: Array<{ id: ReserveMode; name: string; hint: string }> = [
  { id: 'salvo', name: 'Salve', hint: '4× kurz und brutal stark – rammt sich durch alles' },
  { id: 'twin', name: 'Doppel', hint: '2× mittellang, solider Schub' },
  { id: 'long', name: 'Dauerbrenner', hint: '1× sehr lang und sanft – nur einmal drücken' },
];

export function reserveSpec(mode: ReserveMode, l: number): ReserveSpec {
  switch (mode) {
    case 'salvo':
      return { charges: 4, dur: 1.0 + 0.2 * l, power: 2.2 + 0.13 * l, ram: true };
    case 'long':
      return { charges: 1, dur: 6.0 + 1.2 * l, power: 1.0 + 0.035 * l, ram: false };
    default:
      return { charges: 2, dur: 2.75 + 0.55 * l, power: 1.25 + 0.055 * l, ram: false };
  }
}

export function reserveText(mode: ReserveMode, l: number): string {
  if (l <= 0) return 'keine';
  const r = reserveSpec(mode, l);
  return `${r.charges}× ${r.dur.toFixed(1)} s mit x${r.power.toFixed(2)} Schub`;
}
