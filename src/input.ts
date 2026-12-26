import { boundTarget, type Point } from './arm';

export type ControlMode = 'mouse' | 'keyboard' | 'webcam';

export class DesktopInput {
  mode: ControlMode = 'mouse';
  target?: Point;
  closed?: boolean;
  private keys = new Set<string>();
  private pointerDown = false;

  constructor(canvas: HTMLCanvasElement, project: (x: number, y: number) => Point | undefined,
    canPlay: () => boolean, pause: () => void) {
    const aim = (event: PointerEvent) => {
      if (this.mode === 'mouse' && canPlay()) this.target = project(event.clientX, event.clientY);
    };
    canvas.addEventListener('pointermove', aim);
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 || this.mode !== 'mouse' || !canPlay()) return;
      aim(event);
      canvas.setPointerCapture(event.pointerId);
      this.pointerDown = true;
      this.closed = true;
    });
    window.addEventListener('pointerup', event => {
      if (event.button === 0 && this.pointerDown && canPlay()) this.closed = false;
      this.pointerDown = false;
    });
    canvas.addEventListener('lostpointercapture', () => {
      if (this.pointerDown && canPlay()) pause();
      this.pointerDown = false;
    });
    window.addEventListener('keydown', event => {
      if (event.code === 'Escape' && !event.repeat) {
        event.preventDefault();
        pause();
      }
      if (this.mode !== 'keyboard' || !canPlay() ||
        !(event.code.startsWith('Arrow') || event.code === 'Space')) return;
      event.preventDefault();
      this.keys.add(event.code);
      if (event.code === 'Space' && !event.repeat) this.closed = true;
    });
    window.addEventListener('keyup', event => {
      if (event.code === 'Space' && this.keys.has('Space') && canPlay()) this.closed = false;
      this.keys.delete(event.code);
    });
  }

  rearm() {
    this.target = this.closed = undefined;
    this.keys.clear();
    this.pointerDown = false;
  }

  tick(dt: number, position: Point) {
    if (this.mode !== 'keyboard') return;
    const dx = Number(this.keys.has('ArrowRight')) - Number(this.keys.has('ArrowLeft'));
    const dy = Number(this.keys.has('ArrowUp')) - Number(this.keys.has('ArrowDown'));
    if (dx || dy) {
      const target = this.target ?? position;
      const speed = 8 * dt / Math.hypot(dx, dy);
      this.target = boundTarget({ x: target.x + dx * speed, y: target.y + dy * speed });
    } else {
      this.target = undefined;
    }
  }
}
