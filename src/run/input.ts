// Keyboard + pointer input for the flight.

/** What one simulation step of a flight sees of the input (live from Input, or from a recording). */
export interface FlightInput {
  left: boolean;
  right: boolean;
  boost: boolean;
  cut: boolean;
  pointerDown: boolean;
  /** Pointer went down since the last step. */
  clicked: boolean;
  /** Pointer position in world units (already converted from screen pixels). */
  pointerX: number;
  wasPressed(...codes: string[]): boolean;
}

export class Input {
  keys = new Set<string>();
  pressed = new Set<string>(); // edge-triggered, cleared each frame by consume()
  pointerDown = false;
  /** Pointer went down since the last consume() (edge-triggered). */
  clicked = false;
  pointerX = 0; // screen px
  pointerY = 0;
  private boundDown = (e: KeyboardEvent) => this.onDown(e);
  private boundUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  private boundPDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement)?.id !== 'game') return;
    this.pointerDown = true;
    this.clicked = true;
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
  };
  private boundPMove = (e: PointerEvent) => {
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
  };
  private boundPUp = () => (this.pointerDown = false);
  private boundBlur = () => {
    this.keys.clear();
    this.pointerDown = false;
  };

  constructor() {
    window.addEventListener('keydown', this.boundDown);
    window.addEventListener('keyup', this.boundUp);
    window.addEventListener('pointerdown', this.boundPDown);
    window.addEventListener('pointermove', this.boundPMove);
    window.addEventListener('pointerup', this.boundPUp);
    window.addEventListener('blur', this.boundBlur);
  }

  private onDown(e: KeyboardEvent) {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (!this.keys.has(e.code)) this.pressed.add(e.code);
    this.keys.add(e.code);
  }

  get left() {
    return this.keys.has('KeyA') || this.keys.has('ArrowLeft');
  }
  get right() {
    return this.keys.has('KeyD') || this.keys.has('ArrowRight');
  }
  get boost() {
    return this.keys.has('Space') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }
  get cut() {
    return this.keys.has('KeyS') || this.keys.has('ArrowDown');
  }
  wasPressed(...codes: string[]) {
    return codes.some((c) => this.pressed.has(c));
  }
  consume() {
    this.pressed.clear();
    this.clicked = false;
  }

  dispose() {
    window.removeEventListener('keydown', this.boundDown);
    window.removeEventListener('keyup', this.boundUp);
    window.removeEventListener('pointerdown', this.boundPDown);
    window.removeEventListener('pointermove', this.boundPMove);
    window.removeEventListener('pointerup', this.boundPUp);
    window.removeEventListener('blur', this.boundBlur);
  }
}
