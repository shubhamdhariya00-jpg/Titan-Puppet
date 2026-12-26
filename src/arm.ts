import { Vector3 } from 'three';

export interface Point { x: number; y: number }
export const REACH = { minX: -8.5, maxX: 8.3, minY: 0.83, maxY: 7.35 };
export const SHOULDER = new Vector3(-0.8, 1.48, -2.55);
export const LINKS = [5.85, 5.65] as const;
const UP = new Vector3(0, 1, 0);
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function boundTarget(point: Point): Point {
  return {
    x: clamp(point.x, REACH.minX, REACH.maxX),
    y: clamp(point.y, REACH.minY, REACH.maxY),
  };
}

export function solveArm(goal: Point) {
  const { x, y } = boundTarget(goal);
  const axis = new Vector3(x, y, 0).sub(SHOULDER);
  const [upper, lower] = LINKS;
  const distance = clamp(axis.length(), Math.abs(upper - lower) + 0.01, upper + lower - 0.01);
  axis.normalize();
  // The plane is in front of the shoulder. The axis always has a Z component.
  const lift = UP.clone().addScaledVector(axis, -UP.dot(axis)).normalize();
  const along = (upper * upper + distance * distance - lower * lower) / (2 * distance);
  const elbow = SHOULDER.clone().addScaledVector(axis, along)
    .addScaledVector(lift, Math.sqrt(Math.max(0, upper * upper - along * along)));
  const tip = SHOULDER.clone().addScaledVector(axis, distance);
  return { elbow, tip };
}
