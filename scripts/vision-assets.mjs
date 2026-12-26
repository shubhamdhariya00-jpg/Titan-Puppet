import { cp, mkdir } from 'node:fs/promises';

const from = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url);
const to = new URL('../public/vision/', import.meta.url);
await mkdir(to, { recursive: true });
await cp(from, to, { recursive: true });
