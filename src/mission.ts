import { boundTarget, solveArm, type Point } from './arm';
import { BAYS, BELT, CargoSimulation, type CargoEvent, type Kind } from './cargo';

export const DURATION = 90;
export const TARGET = 800;
export const STEP = 1 / 60;
export const PHASE_NAMES = ['Conveyor intake', 'Cargo sorting', 'Overhead breach'];
export const PHASE_TEXT = [
  'Rescue power cells before they reach the end of the belt.',
  'Match each crate’s symbol to the right delivery bay.',
  'Watch for amber markers. More cargo is falling from above.',
];

interface Shipment { at: number; kind: Kind; drop?: number; speed?: number }
const SHIPMENTS: Shipment[] = [
  { at: 1, kind: 'cell', speed: 0.95 }, { at: 8, kind: 'cell', speed: 0.95 },
  { at: 16, kind: 'cell', speed: 1 }, { at: 24, kind: 'cell', speed: 1.1 },
  { at: 30, kind: 'med', speed: 1.25 }, { at: 36, kind: 'cell', speed: 1.25 },
  { at: 42, kind: 'med', speed: 1.3 }, { at: 48, kind: 'cell', speed: 1.35 },
  { at: 53, kind: 'med', speed: 1.4 }, { at: 58, kind: 'med', drop: -4.8 },
  { at: 63, kind: 'cell', speed: 1.55 }, { at: 66, kind: 'cell', drop: -1.7 },
  { at: 70, kind: 'med', speed: 1.55 }, { at: 74, kind: 'med', drop: 1.2 },
  { at: 78, kind: 'cell', speed: 1.65 }, { at: 82, kind: 'cell', drop: -4.8 },
  { at: 86, kind: 'med', drop: -1.7 },
];

export type Screen = 'lobby' | 'tutorial' | 'mission' | 'results';
export type Cue = 'incoming' | 'grab' | 'correct' | 'wrong' | 'miss';
export class Mission {
  screen: Screen = 'lobby';
  paused = false;
  elapsed = 0;
  clock = 0;
  score = 0;
  delivered = 0;
  misses = 0;
  streak = 0;
  cargo = new CargoSimulation();
  target: Point = { x: -2.6, y: 3.0 };
  arm = solveArm(this.target);
  notice = { title: '', detail: '', tone: '', until: 0 };
  flash?: { bay: Kind; good: boolean; until: number };
  private next = 0;
  private warned = false;

  constructor(private readonly sound: (cue: Cue) => void) {}
  get phase() { return this.elapsed < 30 ? 0 : this.elapsed < 56 ? 1 : 2; }
  get active() { return this.screen === 'tutorial' || this.screen === 'mission'; }
  get warning() {
    const entry = SHIPMENTS[this.next];
    return this.screen === 'mission' && this.warned ? entry?.drop : undefined;
  }

  start(tutorial: boolean) {
    this.screen = tutorial ? 'tutorial' : 'mission';
    this.paused = false;
    this.elapsed = this.clock = this.score = this.delivered = this.misses = this.streak = this.next = 0;
    this.warned = false;
    this.flash = undefined;
    this.cargo = new CargoSimulation();
    this.target = { x: -2.6, y: 3.0 };
    this.arm = solveArm(this.target);
    this.notice = { title: '', detail: '', tone: '', until: 0 };
    if (tutorial) this.cargo.spawn('cell', -2.7, BELT.centerY, 'stationary');
    else this.announce(PHASE_NAMES[0], PHASE_TEXT[0], 'info', 3);
  }

  private announce(title: string, detail: string, tone: string, duration = 2.2) {
    this.notice = { title, detail, tone, until: this.clock + duration };
  }

  private onCargo = (event: CargoEvent) => {
    this.sound(event.type);
    if (event.type === 'grab') return;
    if (event.type === 'correct') {
      if (this.screen === 'tutorial') {
        this.start(false);
        this.announce('Training complete', 'Your 90-second rescue mission is underway.', 'good', 3);
        return;
      }
      this.delivered++;
      this.streak++;
      const bonus = Math.min(4, this.streak - 1) * 25;
      this.score += 100 + bonus;
      this.flash = { bay: event.bay, good: true, until: this.clock + 0.8 };
      this.announce('Delivery confirmed', bonus ? `+${100 + bonus} pts · ${this.streak} in a row` : '+100 pts', 'good');
    } else if (event.type === 'wrong') {
      this.streak = 0;
      this.flash = { bay: event.bay, good: false, until: this.clock + 0.9 };
      this.announce('Wrong delivery bay', `Pick it up and move it to ${BAYS[event.item.kind].name}.`, 'wrong');
    } else {
      this.misses++;
      this.streak = 0;
      this.announce('Cargo lost', 'A crate left the recovery area.', 'miss');
    }
  };

  step(dt: number, desired?: Point, closed?: boolean) {
    if (!this.active || this.paused) return;
    this.clock += dt;
    if (this.screen === 'mission') {
      const previous = this.phase;
      this.elapsed = Math.min(DURATION, this.elapsed + dt);
      if (DURATION - this.elapsed < 1e-8) {
        this.elapsed = DURATION;
        this.screen = 'results';
        return;
      }
      if (this.phase !== previous) this.announce(PHASE_NAMES[this.phase], PHASE_TEXT[this.phase], 'info', 3);
      const entry = SHIPMENTS[this.next];
      if (entry && this.elapsed + 1e-8 >= entry.at) {
        if (entry.drop === undefined) {
          this.cargo.spawn(entry.kind, BELT.right - 0.2, BELT.centerY, 'belt', entry.speed);
          this.sound('incoming');
        } else {
          this.cargo.spawn(entry.kind, entry.drop, 7.1, 'air', 1.45);
        }
        this.next++;
        this.warned = false;
      } else if (entry?.drop !== undefined && !this.warned && this.elapsed >= entry.at - 1.6) {
        this.warned = true;
        this.sound('incoming');
        this.announce('Overhead drop', 'Move toward the amber marker.', 'wrong', 1.6);
      }
    }
    if (desired) {
      const target = boundTarget(desired);
      const ease = 1 - Math.exp(-dt * 21);
      this.target.x += (target.x - this.target.x) * ease;
      this.target.y += (target.y - this.target.y) * ease;
      this.arm = solveArm(this.target);
    }
    if (closed !== undefined) this.cargo.grip(closed, this.arm.tip, this.onCargo);
    this.cargo.step(dt, this.arm.tip, this.screen === 'tutorial', this.onCargo);
  }
}
