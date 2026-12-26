import { describe, expect, it } from 'vitest';
import { BAYS, BELT, CargoSimulation, type CargoEvent } from '../src/cargo';
import { LINKS, REACH, SHOULDER, solveArm } from '../src/arm';
import { Mission, STEP } from '../src/mission';
import { HandTracker, measureHand, type HandSample } from '../src/hands';

function stepFor(game: Mission, seconds: number, target = game.target, closed?: boolean) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) game.step(STEP, target, closed);
}

const sample = (label: string, x: number, y: number, openness = 0.65, confidence = 0.97): HandSample =>
  ({ label, center: { x, y }, openness, confidence });

function calibrate(swap = false) {
  const tracker = new HandTracker();
  const move = swap ? 'Right' : 'Left';
  const grip = swap ? 'Left' : 'Right';
  tracker.update([sample(move, 0.27, 0.4)], 0);
  tracker.update([sample(move, 0.27, 0.4)], 370);
  expect(tracker.stage).toBe('range');
  tracker.update([sample(move, 0.18, 0.25)], 410);
  tracker.update([sample(move, 0.52, 0.66)], 460);
  expect(tracker.rangeReady).toBe(true);
  tracker.finishRange();
  tracker.update([sample(grip, 0.75, 0.47)], 500);
  tracker.update([sample(grip, 0.75, 0.47)], 880);
  expect(tracker.stage).toBe('ready');
  return { tracker, move, grip };
}

describe('arm and cargo simulation', () => {
  it('solves extreme and base-aligned requests with fixed links, no flips and every bay in reach', () => {
    const goals = [
      { x: -900, y: -500 }, { x: 500, y: 600 }, { x: SHOULDER.x, y: SHOULDER.y },
      { x: BAYS.cell.x, y: 1.09 }, { x: BAYS.med.x, y: 1.09 }, { x: -4.8, y: 7.1 },
    ];
    for (const goal of goals) {
      const { elbow, tip } = solveArm(goal);
      expect(elbow.distanceTo(SHOULDER)).toBeCloseTo(LINKS[0]);
      expect(elbow.distanceTo(tip)).toBeCloseTo(LINKS[1]);
      expect(tip.z).toBeCloseTo(0);
      expect(tip.x).toBeCloseTo(Math.max(REACH.minX, Math.min(REACH.maxX, goal.x)));
    }
    let last = solveArm({ x: -8, y: 1.48 }).elbow;
    for (let x = -8; x < 8; x += 0.025) {
      const { elbow } = solveArm({ x, y: SHOULDER.y });
      expect(elbow.distanceTo(last)).toBeLessThan(0.05);
      last = elbow;
    }
  });

  it('grabs one item per closure and scores correct and missed cargo once', () => {
    const sim = new CargoSimulation();
    const events: CargoEvent[] = [];
    const report = (event: CargoEvent) => events.push(event);
    const point = { x: 2, y: BELT.centerY };
    const first = sim.spawn('cell', point.x, point.y, 'stationary');
    sim.spawn('cell', point.x + 0.1, point.y, 'belt');
    sim.grip(true, point, report);
    sim.grip(true, point, report);
    expect(sim.held?.id).toBe(first.id);
    for (let i = 0; i < 12; i++) sim.step(STEP, { x: BAYS.med.x, y: 2 }, false, report);
    sim.grip(false, point, report);
    for (let i = 0; i < 50; i++) sim.step(STEP, point, false, report);
    expect(events.map(event => event.type)).toEqual(['grab', 'wrong']);
    expect(first.motion).toBe('stationary');
    sim.grip(true, first, report);
    sim.step(STEP, { x: BAYS.cell.x, y: 2 }, false, report);
    sim.grip(false, point, report);
    for (let i = 0; i < 800; i++) sim.step(STEP, point, false, report);
    expect(events.map(event => event.type)).toEqual(['grab', 'wrong', 'grab', 'correct', 'miss']);
  });

  it('freezes held cargo, mission time, and upcoming spawns throughout a pause', () => {
    const game = new Mission(() => {});
    game.start(false);
    stepFor(game, 1.05, { x: 2.5, y: BELT.centerY });
    stepFor(game, 0.04, game.target, true);
    const held = game.cargo.held;
    const prior = game.elapsed;
    expect(held).toBeDefined();
    game.paused = true;
    stepFor(game, 20, { x: BAYS.cell.x, y: 2 }, false);
    expect(game.elapsed).toBe(prior);
    expect(game.cargo.items).toEqual([held]);
    expect(held?.x).toBeCloseTo(game.arm.tip.x);
    game.paused = false;
    stepFor(game, 0.5, { x: BAYS.cell.x, y: 2 });
    expect(game.cargo.held).toBe(held);
    expect(held?.x).toBeCloseTo(BAYS.cell.x, 2);
  });
});

describe('simulated hand tracking', () => {
  it('measures pinch in palm units and compensates the image aspect', () => {
    const points = Array.from({ length: 21 }, () => ({ x: 0.3, y: 0.4 }));
    points[9].y = 0.6;
    points[17].x = 0.4;
    points[4].x = 0.36;
    points[8].x = 0.39;
    const first = measureHand(points, 'Right', 0.98, 1.5);
    const scaled = points.map(point => ({ x: point.x / 2, y: point.y / 2 }));
    expect(measureHand(scaled, 'Right', 0.98, 1.5).openness).toBeCloseTo(first.openness);
    expect(first.center.x).toBeCloseTo(0.68);
  });

  it.each([false, true])('calibrates explicit roles (swap=%s), distinguishes crossing palms and ignores ambiguous labels', swap => {
    const { tracker, move, grip } = calibrate(swap);
    tracker.update([sample(grip, 0.61, 0.45), sample(move, 0.44, 0.44)], 930);
    tracker.update([sample(move, 0.52, 0.44), sample(grip, 0.52, 0.45)], 980);
    tracker.update([sample(grip, 0.40, 0.45), sample(move, 0.56, 0.44)], 1030);
    expect(tracker.visible.move?.label).toBe(move);
    expect(tracker.visible.grip?.label).toBe(grip);
    expect(tracker.target?.x).toBe(REACH.maxX);
    tracker.update([sample(move, 0.48, 0.44, 0.65, 0.51)], 1080);
    expect(tracker.visible).toEqual({});
    expect(tracker.target).toBeUndefined();
  });

  it('debounces pinch and release, freezes on brief loss and preserves attached cargo through recovery', () => {
    const { tracker, move, grip } = calibrate();
    const game = new Mission(() => {});
    game.start(true);
    const update = (now: number, pinch: number, hand = true) => tracker.update(
      hand ? [sample(move, 0.35, 0.49), sample(grip, 0.72, 0.45, pinch)] : [], now);
    tracker.rearm(false);
    update(920, 0.22);
    update(975, 0.38);
    expect(tracker.closed).toBeUndefined();
    update(1020, 0.23);
    update(1070, 0.24);
    update(1120, 0.25);
    expect(tracker.closed).toBe(true);
    update(1170, 0.4);
    expect(tracker.closed).toBe(true);
    stepFor(game, 0.3, { x: -2.7, y: BELT.centerY });
    stepFor(game, STEP, undefined, tracker.closed);
    expect(game.cargo.held).toBeDefined();
    const held = game.cargo.held;
    const x = held?.x;
    update(1230, 0.4, false);
    expect(tracker.lost(1230)).toBe(false);
    expect(tracker.target).toBeUndefined();
    stepFor(game, 0.15, undefined, tracker.closed);
    expect(held?.x).toBe(x);
    expect(tracker.lost(1821)).toBe(true);
    game.paused = true;
    update(1850, 0.65);
    expect(tracker.stable(1850)).toBe(false);
    for (let now = 1900; now <= 2300; now += 50) update(now, 0.65);
    expect(tracker.stable(2300)).toBe(true);
    stepFor(game, 0.5, undefined, tracker.closed);
    expect(game.cargo.held).toBe(held);
    tracker.rearm(game.cargo.closed, true);
    game.paused = false;
    update(2350, 0.65);
    update(2400, 0.65);
    stepFor(game, 0.1, undefined, tracker.closed);
    expect(game.cargo.held).toBe(held);
    update(2450, 0.65);
    stepFor(game, 0.1, undefined, tracker.closed);
    expect(game.cargo.held).toBe(held);
    update(2500, 0.23);
    update(2550, 0.65);
    update(2600, 0.65);
    expect(tracker.closed).toBeUndefined();
    update(2650, 0.65);
    stepFor(game, 0.1, undefined, tracker.closed);
    expect(game.cargo.held).toBeUndefined();
  });
});
