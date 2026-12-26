import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const address = process.env.TITAN_URL ?? 'http://127.0.0.1:5173';
const executablePath = process.env.TITAN_CHROME;
const browser = await chromium.launch({
  executablePath, headless: true,
  args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1180, height: 770 }, deviceScaleFactor: 0.6 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('titan-settings', JSON.stringify({ high: false, muted: true }));
    window.cameraRequests = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      window.cameraRequests++;
      throw new DOMException('Test denied camera permission', 'NotAllowedError');
    };
  });
  await page.goto(address);
  await page.waitForFunction(() => !!window.titanVerify);
  assert.equal(await page.evaluate(() => window.cameraRequests), 0);
  const state = () => page.evaluate(() => window.titanVerify.state());
  const wait = (predicate, data, timeout = 15000) =>
    page.waitForFunction(predicate, data, { timeout, polling: 65 });
  const aim = async point => {
    const screen = await page.evaluate(point => window.titanVerify.project(point), point);
    await page.mouse.move(screen.x, screen.y);
  };
  const moveTo = async point => {
    await aim(point);
    await wait(point => {
      const claw = window.titanVerify.state().claw;
      return Math.hypot(claw.x - point.x, claw.y - point.y) < 0.24;
    }, point);
  };
  const grab = async item => {
    if (item.motion === 'belt') {
      const intercept = item.x - 1.75;
      await moveTo({ x: intercept, y: item.y });
      await wait(({ id, intercept }) => {
        const crate = window.titanVerify.state().cargo.find(crate => crate.id === id);
        return crate && crate.x <= intercept + 0.31;
      }, { id: item.id, intercept });
    } else {
      await moveTo(item);
    }
    await page.mouse.down();
    try {
      await wait(id => window.titanVerify.state().held === id, item.id, 5000);
    } catch (error) {
      console.error('Grab state:', await state());
      throw error;
    }
  };
  const place = async kind => {
    await moveTo({ x: kind === 'cell' ? 4.45 : 7.05, y: 1.6 });
    await page.mouse.up();
  };
  const incoming = async kind => {
    await wait(kind => window.titanVerify.state().cargo.some(crate => crate.kind === kind && crate.x > -3), kind, 30000);
    return (await state()).cargo.find(crate => crate.kind === kind && crate.x > -3);
  };

  if (process.env.TITAN_SCREENSHOT) await page.screenshot({ path: process.env.TITAN_SCREENSHOT });
  await page.getByRole('button', { name: 'Start tutorial' }).click();
  await wait(() => window.titanVerify.state().screen === 'tutorial');
  await grab((await state()).cargo[0]);
  await page.keyboard.press('Escape');
  const frozen = await state();
  assert(frozen.paused && frozen.held);
  await page.mouse.up();
  await page.waitForTimeout(700);
  const still = await state();
  assert.equal(still.elapsed, frozen.elapsed);
  assert.deepEqual(still.cargo, frozen.cargo);
  await page.getByRole('button', { name: 'Resume mission' }).click();
  assert.equal((await state()).held, frozen.held);
  // Re-establish a physical button hold after resuming, then set it in the wrong bay.
  const currentScreen = await page.evaluate(() => window.titanVerify.project(window.titanVerify.state().claw));
  await page.mouse.move(currentScreen.x, currentScreen.y);
  await page.mouse.down();
  await place('med');
  await page.getByText('Wrong delivery bay').waitFor({ state: 'visible' });
  const rejected = await state();
  assert.equal(rejected.score, 0);
  assert.equal(rejected.cargo[0].motion, 'stationary');
  await grab(rejected.cargo[0]);
  await place('cell');
  await wait(() => window.titanVerify.state().screen === 'mission');
  console.log('Tutorial passed: grab, pause with cargo attached, wrong bay, recovery, correct bay.');

  await grab(await incoming('cell'));
  await place('cell');
  await wait(() => window.titanVerify.state().score === 100);
  await grab(await incoming('cell'));
  await place('cell');
  await wait(() => window.titanVerify.state().score === 225);
  assert.equal((await state()).streak, 2);
  await grab(await incoming('cell'));
  await place('cell');
  await wait(() => window.titanVerify.state().score === 375);
  await grab(await incoming('cell'));
  await place('cell');
  await wait(() => window.titanVerify.state().score === 550);
  await wait(() => window.titanVerify.state().phase === 1, undefined, 35000);
  await grab(await incoming('med'));
  await place('med');
  await wait(() => window.titanVerify.state().score === 750);
  console.log('Phases 1 and 2 passed: deterministic intake, both cargo types, consecutive bonus.');

  // Deny camera mid-round and verify the exact round survives returning to mouse.
  await page.keyboard.press('Escape');
  const beforeCamera = await state();
  await page.getByRole('group', { name: 'Pause menu controls' }).getByRole('button', { name: 'Webcam' }).click();
  await page.getByRole('heading', { name: 'Camera unavailable' }).waitFor();
  await page.getByRole('button', { name: 'Use Mouse Controls' }).click();
  const afterCamera = await state();
  assert.equal(afterCamera.mode, 'mouse');
  assert.equal(afterCamera.score, beforeCamera.score);
  assert.deepEqual(afterCamera.cargo, beforeCamera.cargo);
  assert(afterCamera.elapsed - beforeCamera.elapsed < 0.45);
  assert.equal(await page.evaluate(() => window.cameraRequests), 1);
  console.log('Camera permission explicitly requested once after selection. Denial preserved mission progress.');

  await wait(() => window.titanVerify.state().phase === 2, undefined, 45000);
  await wait(() => window.titanVerify.state().warning === -4.8, undefined, 10000);
  assert.equal((await state()).cargo.some(crate => crate.x === -4.8 && crate.motion === 'air'), false);
  await wait(() => window.titanVerify.state().cargo.some(crate => crate.kind === 'med' && crate.x === -4.8 && crate.motion === 'air'), undefined);
  const falling = (await state()).cargo.find(crate => crate.kind === 'med' && crate.x === -4.8);
  await wait(id => window.titanVerify.state().cargo.some(crate => crate.id === id && crate.motion === 'belt'), falling.id);
  await grab((await state()).cargo.find(crate => crate.id === falling.id));
  await place('med');
  await wait(() => window.titanVerify.state().delivered === 6);
  await wait(() => window.titanVerify.state().misses > 0);
  await wait(() => window.titanVerify.state().screen === 'results', undefined, 65000);
  const finished = await state();
  assert.equal(finished.elapsed, 90);
  assert(finished.score >= 800);
  assert.equal(await page.locator('#time').textContent(), '00:00');
  assert.equal(await page.locator('#result-delivered').textContent(), String(finished.delivered));
  assert.equal(await page.locator('#result-missed').textContent(), String(finished.misses));
  assert.equal(await page.locator('#result-score').textContent(), String(finished.score));
  console.log(`Phase 3 and results passed: warning, falling crate delivery, losses, 90-second timer. ${finished.delivered} delivered, ${finished.misses} missed, ${finished.score} points.`);

  await page.getByRole('button', { name: 'Retry mission' }).click();
  const retry = await state();
  assert.equal(retry.screen, 'mission');
  assert.equal(retry.score, 0);
  assert.equal(retry.delivered, 0);
  assert.equal(retry.misses, 0);
  assert(retry.elapsed < 0.4);
  await page.keyboard.press('Escape');
  await page.getByRole('group', { name: 'Pause menu controls' }).getByRole('button', { name: 'Keyboard' }).click();
  await page.getByRole('button', { name: 'Resume mission' }).click();
  const start = await state();
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(320);
  await page.keyboard.up('ArrowRight');
  assert((await state()).claw.x > start.claw.x + 0.5);
  await page.keyboard.down('Space');
  await page.waitForFunction(() => document.querySelector('#grip-state').textContent.includes('CLOSED'));
  await page.keyboard.up('Space');
  await page.waitForFunction(() => document.querySelector('#grip-state').textContent.includes('OPEN'));
  assert.deepEqual(errors, []);
  console.log('Retry and keyboard controls passed. No uncaught browser errors.');

  if (process.env.TITAN_MODEL_FILE) {
    const probe = await browser.newPage();
    await probe.route('**/model-probe', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>TITAN model probe</title>',
    }));
    await probe.route('https://storage.googleapis.com/mediapipe-models/**', route =>
      route.fulfill({ path: process.env.TITAN_MODEL_FILE, contentType: 'application/octet-stream' }));
    await probe.goto(address + '/model-probe');
    const detections = await probe.evaluate(async () => {
      const { createHandLandmarker } = await import('/src/webcam.ts');
      const detector = await createHandLandmarker();
      const frame = document.createElement('canvas');
      frame.width = 320;
      frame.height = 240;
      try {
        return detector.detectForVideo(frame, performance.now()).landmarks.length;
      } finally {
        detector.close();
      }
    });
    assert.equal(detections, 0);
    console.log('MediaPipe loaded its real WASM and model and ran local video-mode inference on a blank frame.');
  }
} finally {
  await browser.close();
}
