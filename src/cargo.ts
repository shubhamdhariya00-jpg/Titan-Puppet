import type { Point } from './arm';

export const BELT = { left: -8.65, right: 2.75, centerY: 1.46, surface: 1.02 };
export const FLOOR = 0.47;
export const BAYS = {
  cell: { x: 4.45, surface: 0.65, symbol: '◇', name: 'Power cells', color: '#48e7d2' },
  med: { x: 7.05, surface: 0.65, symbol: '+', name: 'Med supplies', color: '#ffc36c' },
} as const;
export type Kind = keyof typeof BAYS;
export type CargoMotion = 'belt' | 'air' | 'floor' | 'held' | 'stationary';
export interface Cargo extends Point {
  id: number;
  kind: Kind;
  motion: CargoMotion;
  vy: number;
  speed: number;
}
export type CargoEvent =
  | { type: 'grab'; item: Cargo }
  | { type: 'correct' | 'wrong'; item: Cargo; bay: Kind }
  | { type: 'miss'; item: Cargo };

export class CargoSimulation {
  items: Cargo[] = [];
  held?: Cargo;
  closed = false;
  private serial = 0;

  spawn(kind: Kind, x: number, y: number, motion: CargoMotion, speed = 1) {
    const item = { id: ++this.serial, kind, x, y, motion, vy: 0, speed };
    this.items.push(item);
    return item;
  }

  nearest(target: Point) {
    if (this.closed) return undefined;
    let best = 0.86;
    let result: Cargo | undefined;
    for (const item of this.items) {
      const distance = Math.hypot(item.x - target.x, item.y - target.y);
      if (distance < best) {
        best = distance;
        result = item;
      }
    }
    return result;
  }

  grip(closed: boolean, target: Point, notify: (event: CargoEvent) => void) {
    if (closed === this.closed) return;
    const match = closed ? this.nearest(target) : undefined;
    this.closed = closed;
    if (match) {
      match.motion = 'held';
      this.held = match;
      notify({ type: 'grab', item: match });
    } else if (this.held) {
      this.held.motion = 'air';
      this.held.vy = 0;
      this.held = undefined;
    }
  }

  step(dt: number, tip: Point, tutorial: boolean, notify: (event: CargoEvent) => void) {
    this.items = this.items.filter(item => {
      if (item.motion === 'held') {
        item.x = tip.x;
        item.y = tip.y;
      } else if (item.motion === 'belt') {
        item.x -= item.speed * dt;
        if (item.x < BELT.left) {
          notify({ type: 'miss', item });
          return false;
        }
      } else if (item.motion === 'air') {
        const previousY = item.y;
        item.vy -= 9.8 * dt;
        item.y += item.vy * dt;
        const bay = (Object.keys(BAYS) as Kind[]).find(key => Math.abs(item.x - BAYS[key].x) <= 0.99);
        if (bay && item.y <= BAYS[bay].surface + 0.44) {
          if (bay === item.kind) {
            notify({ type: 'correct', item, bay });
            return false;
          }
          item.y = BAYS[bay].surface + 0.44;
          item.motion = 'stationary';
          notify({ type: 'wrong', item, bay });
        } else if (item.x >= BELT.left && item.x <= BELT.right && previousY >= BELT.centerY - 0.001 && item.y <= BELT.centerY) {
          item.y = BELT.centerY;
          item.motion = tutorial ? 'stationary' : 'belt';
        } else if (item.y <= FLOOR + 0.44) {
          item.y = FLOOR + 0.44;
          item.motion = tutorial ? 'stationary' : 'floor';
        }
      } else if (item.motion === 'floor') {
        // Damaged floor slants toward the extraction hatch.
        item.x -= 1.25 * dt;
        if (item.x < BELT.left) {
          notify({ type: 'miss', item });
          return false;
        }
      }
      return true;
    });
  }
}
