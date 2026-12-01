const FORWARD = ['KeyW', 'ArrowUp'];
const BACK = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const JUMP = ['Space'];
const CAPTURED = new Set([...FORWARD, ...BACK, ...LEFT, ...RIGHT, ...JUMP]);

export interface MoveAxis {
  x: number; // -1 left .. +1 right
  y: number; // -1 back .. +1 forward
}

export class Input {
  private keys = new Set<string>();
  private jumpQueued = false;
  private dragX = 0;
  private dragging = false;

  constructor(dragTarget: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (CAPTURED.has(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (JUMP.includes(e.code) && !e.repeat) this.jumpQueued = true;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    dragTarget.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      dragTarget.setPointerCapture(e.pointerId);
    });
    dragTarget.addEventListener('pointermove', (e) => {
      if (this.dragging) this.dragX += e.movementX;
    });
    const endDrag = () => (this.dragging = false);
    dragTarget.addEventListener('pointerup', endDrag);
    dragTarget.addEventListener('pointercancel', endDrag);
  }

  get axis(): MoveAxis {
    const held = (codes: string[]) => codes.some((c) => this.keys.has(c));
    return {
      x: (held(RIGHT) ? 1 : 0) - (held(LEFT) ? 1 : 0),
      y: (held(FORWARD) ? 1 : 0) - (held(BACK) ? 1 : 0),
    };
  }

  /** True once per Space press. */
  consumeJump(): boolean {
    const j = this.jumpQueued;
    this.jumpQueued = false;
    return j;
  }

  /** Horizontal drag in pixels since the last call. */
  consumeDragX(): number {
    const d = this.dragX;
    this.dragX = 0;
    return d;
  }
}
