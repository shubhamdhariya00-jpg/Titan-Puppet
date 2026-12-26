import { clamp, REACH, type Point } from './arm';

export interface HandSample {
  center: Point;
  label: string;
  confidence: number;
  openness: number;
}
type Role = 'move' | 'grip';
interface Identity { label: string; center: Point; seen: number }
export const TRACKING_LOSS_MS = 650;
export const STABLE_MS = 420;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function measureHand(points: Point[], label: string, confidence: number, aspect: number): HandSample {
  const palm = [0, 5, 9, 13, 17].map(index => points[index]);
  const center = {
    x: 1 - palm.reduce((sum, point) => sum + point.x, 0) / palm.length,
    y: palm.reduce((sum, point) => sum + point.y, 0) / palm.length,
  };
  const span = (a: number, b: number) => Math.hypot(
    (points[a].x - points[b].x) * aspect, points[a].y - points[b].y,
  );
  const palmSize = (span(0, 9) + span(5, 17)) / 2;
  return { center, label, confidence, openness: span(4, 8) / Math.max(0.012, palmSize) };
}

export class HandTracker {
  roles: Partial<Record<Role, Identity>> = {};
  visible: Partial<Record<Role, HandSample>> = {};
  stage: 'move' | 'range' | 'grip' | 'ready' = 'move';
  range = { minX: 1, maxX: 0, minY: 1, maxY: 0 };
  target?: Point;
  closed?: boolean;
  private baseline?: boolean;
  private needsBaseline = false;
  private candidate?: { closed: boolean; since: number };
  private calibration?: { hand: HandSample; since: number };
  private stableSince?: number;
  private lastBoth = 0;
  private lastSample = -Infinity;

  get rangeReady() {
    return this.range.maxX - this.range.minX >= 0.20 && this.range.maxY - this.range.minY >= 0.16;
  }

  finishRange() {
    if (this.stage === 'range' && this.rangeReady) {
      this.stage = 'grip';
      this.calibration = undefined;
    }
  }

  rearm(closed: boolean, afterPause = false) {
    this.baseline = closed;
    this.needsBaseline = afterPause;
    this.closed = undefined;
    this.candidate = undefined;
    this.target = undefined;
  }

  lost(now: number) { return this.stage === 'ready' && now - this.lastBoth >= TRACKING_LOSS_MS; }
  stable(now: number) {
    return this.stableSince !== undefined && now - this.stableSince >= STABLE_MS && now - this.lastBoth < 160;
  }

  private assign(samples: HandSample[]) {
    const result: Partial<Record<Role, HandSample>> = {};
    const claimed = new Set<HandSample>();
    for (const role of ['move', 'grip'] as const) {
      const id = this.roles[role];
      if (!id) continue;
      const matches = samples.filter(hand => hand.label === id.label && hand.confidence >= 0.72);
      if (matches.length === 1) {
        result[role] = matches[0];
        claimed.add(matches[0]);
      }
    }
    for (const role of ['move', 'grip'] as const) {
      const id = this.roles[role];
      if (!id || result[role]) continue;
      const other = this.roles[role === 'move' ? 'grip' : 'move'];
      const nearby = samples.filter(hand => !claimed.has(hand) && hand.confidence < 0.72 &&
        distance(hand.center, id.center) < 0.13 &&
        (!other || distance(hand.center, other.center) - distance(hand.center, id.center) > 0.075));
      if (nearby.length === 1) {
        result[role] = nearby[0];
        claimed.add(nearby[0]);
      }
    }
    return result;
  }

  update(samples: HandSample[], now: number) {
    if (now - this.lastSample > 160) this.candidate = undefined;
    this.lastSample = now;
    this.visible = this.assign(samples);
    for (const role of ['move', 'grip'] as const) {
      const hand = this.visible[role];
      if (hand) Object.assign(this.roles[role]!, { center: hand.center, seen: now });
    }
    if (this.stage === 'move' || this.stage === 'grip') {
      const role = this.stage;
      const eligible = samples.filter(hand => hand.confidence >= 0.72 && hand.label !== this.roles.move?.label);
      const hand = eligible.length === 1 ? eligible[0] : undefined;
      if (!hand) {
        this.calibration = undefined;
      } else if (hand.label !== this.calibration?.hand.label ||
        distance(hand.center, this.calibration.hand.center) > 0.09) {
        this.calibration = { hand, since: now };
      } else if (now - this.calibration.since >= 360) {
        this.roles[role] = { label: hand.label, center: hand.center, seen: now };
        this.visible[role] = hand;
        this.stage = role === 'move' ? 'range' : 'ready';
        if (role === 'grip') this.lastBoth = now;
        this.calibration = undefined;
      }
    }
    const move = this.visible.move;
    const grip = this.visible.grip;
    if (move && this.stage === 'range') {
      this.range.minX = Math.min(this.range.minX, move.center.x);
      this.range.maxX = Math.max(this.range.maxX, move.center.x);
      this.range.minY = Math.min(this.range.minY, move.center.y);
      this.range.maxY = Math.max(this.range.maxY, move.center.y);
    }
    if (this.stage !== 'ready') return;
    if (move && grip) {
      if (now - this.lastBoth >= 160) this.stableSince = undefined;
      this.lastBoth = now;
      this.stableSince ??= now;
    } else {
      this.stableSince = undefined;
    }
    this.target = undefined;
    if (move) {
      const { minX, maxX, minY, maxY } = this.range;
      const edge = (value: number, min: number, max: number) => {
        const t = clamp((value - min) / (max - min), 0, 1);
        return t * t * (3 - 2 * t);
      };
      this.target = {
        x: REACH.minX + edge(move.center.x, minX, maxX) * (REACH.maxX - REACH.minX),
        y: REACH.maxY - edge(move.center.y, minY, maxY) * (REACH.maxY - REACH.minY),
      };
    }
    // Require a continuous valid measurement after re-arming or changing state.
    const next = grip && grip.openness < 0.31 ? true : grip && grip.openness > 0.49 ? false : undefined;
    if (this.needsBaseline) {
      // Re-establish the current claw pose before accepting a new gesture.
      if (next === this.baseline) this.needsBaseline = false;
      return;
    }
    if (next === undefined || next === this.closed) {
      this.candidate = undefined;
    } else if (next !== this.candidate?.closed) {
      this.candidate = { closed: next, since: now };
    } else if (now - this.candidate.since >= 90) {
      this.closed = next;
      this.candidate = undefined;
    }
  }
}
