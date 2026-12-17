// Flight recording and replay.
//
// The browser records what the flight saw of the input in every simulation step (1/120 s). The server gets
// the same seed and the same save, replays these steps with the same code and so computes the result itself.
// Nothing the browser claims about the result is trusted.

import type { SaveData } from '../save';
import { computeStats } from '../stats';
import type { FlightInput } from './input';
import { Run, type EdgeChoice } from './run';
import type { RunResult } from './types';

export const STEP = 1 / 120;
/** Longest flight the server replays (game time). */
export const MAX_STEPS = 120 * 60 * 60;

// one bit per input; pressed keys are edge-triggered (true in the step right after the key went down)
const L = 1, R = 2, BOOST = 4, CUT = 8, PDOWN = 16, CLICK = 32;
const P_SPACE = 64, P_ENTER = 128, P_W = 256, P_Q = 512, P_F = 1024, P_E = 2048;
/** UI events: the endless / land buttons of the edge prompt, quitting from the pause menu. */
export const EV_ENDLESS = 4096, EV_LAND = 8192, EV_ABORT = 16384;
const ALL = 32767;
const HELD = L | R | BOOST | CUT | PDOWN;

/** Pointer position is stored in quarter world units. */
const PX_SCALE = 4;

const PRESS: Array<[number, string[]]> = [
  [P_SPACE, ['Space']],
  [P_ENTER, ['Enter']],
  [P_W, ['KeyW', 'ArrowUp']],
  [P_Q, ['KeyQ']],
  [P_F, ['KeyF']],
  [P_E, ['KeyE']],
];

/** One step's input, decoded. */
class StepInput implements FlightInput {
  left = false;
  right = false;
  boost = false;
  cut = false;
  pointerDown = false;
  clicked = false;
  pointerX = 0;
  private mask = 0;
  set(mask: number, px: number) {
    this.mask = mask;
    this.left = !!(mask & L);
    this.right = !!(mask & R);
    this.boost = !!(mask & BOOST);
    this.cut = !!(mask & CUT);
    this.pointerDown = !!(mask & PDOWN);
    this.clicked = !!(mask & CLICK);
    this.pointerX = px / PX_SCALE;
    return this;
  }
  wasPressed(...codes: string[]) {
    for (const [bit, keys] of PRESS) if (this.mask & bit && codes.some((c) => keys.includes(c))) return true;
    return false;
  }
}

/** Steps as run-length encoded triples: [repeat count, input bits, pointer x]. */
export type Recording = number[];

export interface LiveSource {
  left: boolean;
  right: boolean;
  boost: boolean;
  cut: boolean;
  pointerDown: boolean;
  clicked: boolean;
  wasPressed(...codes: string[]): boolean;
}

/** Records a live flight step by step and hands the simulation exactly what it recorded. */
export class Recorder {
  readonly steps: Recording = [];
  private input = new StepInput();
  private events = 0;

  /** A UI event (edge buttons, quit) that takes effect at the start of the next step. */
  event(ev: number) {
    this.events |= ev;
  }

  /** Encode this step's input and return it decoded, so live play sees the same values as the replay. */
  next(src: LiveSource, pointerWorldX: number): { input: FlightInput; events: number } {
    let mask = this.events;
    this.events = 0;
    if (src.left) mask |= L;
    if (src.right) mask |= R;
    if (src.boost) mask |= BOOST;
    if (src.cut) mask |= CUT;
    if (src.pointerDown) mask |= PDOWN;
    if (src.clicked) mask |= CLICK;
    for (const [bit, keys] of PRESS) if (src.wasPressed(...keys)) mask |= bit;
    const px = mask & PDOWN ? Math.round(pointerWorldX * PX_SCALE) : 0;
    const s = this.steps;
    const n = s.length;
    // only held inputs repeat; a step with a key press or UI event always gets its own entry
    if (n && s[n - 2] === mask && s[n - 1] === px && !(mask & ~HELD)) s[n - 3]++;
    else s.push(1, mask, px);
    return { input: this.input.set(mask, px), events: mask };
  }
}

/** Apply a step's UI events to the flight, the same way live and in the replay. Returns false to stop. */
export function applyEvents(run: Run, events: number): boolean {
  if (events & EV_ABORT) {
    run.paused = false;
    run.phase = 'done';
    return false;
  }
  // only valid while the edge prompt is open (chooseEndless refuels the ship)
  if (events & EV_ENDLESS && run.edgePrompt) run.chooseEndless();
  else if (events & EV_LAND && run.edgePrompt) run.land();
  return true;
}

export interface FlightSetup {
  seed: string;
  edgeChoice: EdgeChoice;
}

/** Replay a recorded flight on `save` (as it was at the start). Throws if the recording is malformed. */
export function replay(save: SaveData, setup: FlightSetup, rec: Recording): { result: RunResult; steps: number } {
  if (!Array.isArray(rec) || rec.length % 3 !== 0) throw new Error('bad recording');
  const run = new Run(save, computeStats(save), setup.edgeChoice, setup.seed);
  const input = new StepInput();
  let steps = 0;
  outer: for (let i = 0; i < rec.length; i += 3) {
    const count = rec[i], mask = rec[i + 1], px = rec[i + 2];
    if (!Number.isInteger(count) || count < 1 || (count > 1 && mask & ~HELD) || !Number.isInteger(mask) || mask < 0 || mask > ALL || !Number.isInteger(px) || Math.abs(px) > 1e7)
      throw new Error('bad recording');
    for (let k = 0; k < count; k++) {
      if (++steps > MAX_STEPS) throw new Error('flight too long');
      if (!applyEvents(run, mask)) break outer;
      run.update(STEP, input.set(mask, px));
      if (run.phase === 'done') break outer;
    }
  }
  if (run.phase !== 'done') throw new Error('flight not finished');
  return { result: run.result(), steps };
}
