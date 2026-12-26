import './style.css';
import { Arena } from './arena';
import { Sound } from './audio';
import { BELT } from './cargo';
import { DesktopInput, type ControlMode } from './input';
import { DURATION, Mission, PHASE_TEXT, STEP, TARGET } from './mission';
import { Webcam } from './webcam';
import type { Point } from './arm';
import { Vector3 } from 'three';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as E;
const gameArea = $('arena');
const overlay = $('overlay');
const dialog = $('dialog');
const feed = $('camera-feed');
const sound = new Sound();
const mission = new Mission(cue => sound.play(cue));
const phaseRows = Array.from(document.querySelectorAll<HTMLElement>('.phase'));
const sidebarModes = Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-picker button'));
const period = 1000 / 60;
type Modal = 'settings' | 'camera' | 'tracking' | 'error' | 'results';
let modal: Modal | undefined;
let returnFocus: HTMLElement | undefined;
let swapped = false;
let high = true;
let errorMessage = '';
let shownStage = '';
let lastFrame = performance.now();
let hudScreen = '';
let accumulator = 0;

function loadSettings() {
  try {
    const settings = JSON.parse(localStorage.getItem('titan-settings') ?? '{}');
    sound.muted = settings.muted === true;
    high = settings.high !== false;
    swapped = settings.swapped === true;
  } catch { /* settings are optional */ }
}
function saveSettings() {
  try {
    localStorage.setItem('titan-settings', JSON.stringify({ muted: sound.muted, high, swapped }));
  } catch { /* the mission can run without storage */ }
}
loadSettings();

function createArena() {
  try {
    return new Arena(gameArea);
  } catch (error) {
    button('start').disabled = true;
    button('skip-lobby').disabled = true;
    $('toast-title').textContent = '3D renderer unavailable';
    $('toast-detail').textContent = 'Enable graphics acceleration in Chrome and reload.';
    $('toast').hidden = false;
    throw error;
  }
}
function button(id: string) { return $<HTMLButtonElement>(id); }
const arena = createArena();
arena.setGraphics(high);
mission.cargo.spawn('cell', -3.35, BELT.centerY, 'stationary');
mission.cargo.spawn('cell', 1.4, BELT.centerY, 'stationary');
mission.cargo.spawn('med', 7.05, 1.09, 'stationary');
mission.target = { x: -3.05, y: 3.3 };

const playing = () => mission.active && !mission.paused && !modal;
const desktop = new DesktopInput(arena.renderer.domElement, (x, y) => arena.point(x, y), playing, togglePause);
const webcam = new Webcam($<HTMLVideoElement>('preview'), cameraError);
gameArea.append(feed);

function listen(id: string, action: () => void) { $(id).addEventListener('click', action); }
function updateMute() {
  const label = sound.muted ? 'Unmute audio' : 'Mute audio';
  button('mute').setAttribute('aria-label', label);
  button('mute').title = label;
  button('mute').textContent = sound.muted ? '♫̸' : '♪';
}

function describe(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return 'Camera permission was denied. You can continue with the mouse or retry after allowing Chrome camera access.';
    if (error.name === 'NotFoundError') return 'Chrome could not find a camera. Connect one or continue with the mouse.';
    if (error.name === 'NotReadableError') return 'Chrome could not start the camera. Close other camera apps or continue with the mouse.';
  }
  return 'The camera or hand model could not start. Check the camera and model connection, or continue with the mouse.';
}

function cameraError(error: unknown) {
  errorMessage = describe(error);
  console.warn('Webcam initialization or tracking failed:', error);
  webcam.stop();
  openModal('error');
}

function modesMarkup() {
  return `<div class="mode-picker" role="group" aria-label="Pause menu controls">
    ${(['mouse', 'webcam', 'keyboard'] as const).map(mode =>
      `<button type="button" data-dialog-mode="${mode}" aria-pressed="${mode === desktop.mode}">${mode === 'keyboard' ? 'Keyboard' : mode === 'mouse' ? 'Mouse' : 'Webcam'}</button>`).join('')}
    </div>`;
}

function dialogHead(eyebrow: string, heading: string) {
  return `<div class="eyebrow"><span></span> ${eyebrow}</div><h2 id="dialog-title">${heading}</h2>`;
}

function renderDialog() {
  const tracker = webcam.tracker;
  if (modal === 'settings') {
    dialog.innerHTML = `${dialogHead(mission.active ? 'MISSION ON HOLD' : 'OPERATOR SETTINGS', mission.active ? 'Paused' : 'Settings')}
      ${modesMarkup()}
      <label class="dialog-row">Graphics <select id="graphics"><option value="low">Low</option><option value="high">High</option></select></label>
      <label class="dialog-row">Mute audio <input id="audio-check" type="checkbox"></label>
      <label class="dialog-row">Swap Hands <input id="swap-check" type="checkbox"></label>
      <button id="continue" class="primary full" type="button">${mission.active ? 'Resume mission' : 'Done'}</button>`;
    dialog.querySelectorAll<HTMLButtonElement>('[data-dialog-mode]').forEach(element =>
      element.addEventListener('click', () => selectMode(element.dataset.dialogMode as ControlMode)));
    const graphics = $<HTMLSelectElement>('graphics');
    graphics.value = high ? 'high' : 'low';
    graphics.addEventListener('change', () => { high = graphics.value === 'high'; arena.setGraphics(high); saveSettings(); });
    const audio = $<HTMLInputElement>('audio-check');
    audio.checked = sound.muted;
    audio.addEventListener('change', () => { sound.muted = audio.checked; updateMute(); saveSettings(); });
    const swap = $<HTMLInputElement>('swap-check');
    swap.checked = swapped;
    swap.addEventListener('change', () => {
      swapped = swap.checked;
      saveSettings();
      if (desktop.mode === 'webcam') void startCamera();
    });
    listen('continue', resume);
  } else if (modal === 'camera') {
    const moveHand = swapped ? 'right' : 'left';
    const gripHand = swapped ? 'left' : 'right';
    const stage = webcam.running ? tracker.stage : 'loading';
    shownStage = stage;
    const details = {
      loading: ['Starting webcam', 'Allow camera access in Chrome. The hand model runs on this device.'],
      move: ['Show movement hand', `Hold up only your ${moveHand} hand until the MOVE label appears.`],
      range: ['Set your reach', `Keep your ${moveHand} hand visible. Sweep across a comfortable rectangle, then confirm to lock the range.`],
      grip: ['Show grip hand', `Hold up your ${gripHand} hand until the GRIP label appears. Then show both hands.`],
      ready: ['Webcam calibrated', 'Show both hands until tracking is stable, then confirm. Pinch to grip and release to drop.'],
    }[stage];
    dialog.innerHTML = `${dialogHead('WEBCAM CONTROLS', details[0])}<p>${details[1]}</p><div id="preview-slot"></div>
      ${stage === 'range' ? '<button id="confirm-range" class="primary full" type="button">Confirm movement range</button>' : ''}
      ${stage === 'ready' ? '<button id="continue" class="primary full" type="button">Confirm and continue</button>' : ''}
      <button id="mouse-fallback" class="secondary full" type="button">Use Mouse Controls</button>`;
    listen('mouse-fallback', fallback);
    if (stage === 'range') listen('confirm-range', () => tracker.finishRange());
    if (stage === 'ready') listen('continue', resume);
  } else if (modal === 'tracking') {
    dialog.innerHTML = `${dialogHead('MISSION ON HOLD', 'Tracking paused')}
      <p>Show both calibrated hands to the camera. After confirming, match the claw’s pose with your grip hand before making a new gesture.</p>
      <div id="preview-slot"></div>
      <button id="continue" class="primary full" type="button">Confirm and resume</button>
      <button id="mouse-fallback" class="secondary full" type="button">Use Mouse Controls</button>`;
    listen('continue', resume);
    listen('mouse-fallback', fallback);
  } else if (modal === 'error') {
    dialog.innerHTML = `${dialogHead('WEBCAM CONTROLS', 'Camera unavailable')}
      <p id="camera-error"></p><button id="mouse-fallback" class="primary full" type="button">Use Mouse Controls</button>
      <button id="retry-camera" class="secondary full" type="button">Retry webcam</button>`;
    $('camera-error').textContent = errorMessage;
    listen('mouse-fallback', fallback);
    listen('retry-camera', () => void startCamera());
  } else if (modal === 'results') {
    dialog.innerHTML = `${dialogHead('MISSION REPORT', mission.score >= TARGET ? 'Target reached' : 'Mission complete')}
      <div class="result-message">TARGET ${TARGET} PTS</div>
      <div class="result-stats">
        <div>DELIVERED<strong id="result-delivered">${mission.delivered}</strong></div>
        <div>MISSED<strong id="result-missed">${mission.misses}</strong></div>
        <div>SCORE<strong id="result-score">${mission.score}</strong></div>
      </div>
      <button id="retry" class="primary full" type="button">Retry mission <span>↗</span></button>
      <button id="results-settings" class="secondary full" type="button">Settings</button>`;
    listen('retry', () => begin(false));
    listen('results-settings', () => openModal('settings'));
  }
  refreshCameraButtons(performance.now());
}

function openModal(kind: Modal) {
  if (!modal && document.activeElement instanceof HTMLElement) returnFocus = document.activeElement;
  if (mission.active) mission.paused = true;
  desktop.rearm();
  modal = kind;
  renderDialog();
  overlay.hidden = false;
  $('lobby-actions').inert = true;
  $('active-actions').inert = true;
  dialog.focus({ preventScroll: true });
}

function closeModal() {
  dialog.innerHTML = '';
  modal = undefined;
  overlay.hidden = true;
  $('lobby-actions').inert = false;
  $('active-actions').inert = false;
  returnFocus?.focus({ preventScroll: true });
  returnFocus = undefined;
}

function fallback() {
  webcam.stop();
  desktop.mode = 'mouse';
  resume();
}

function resume() {
  if (desktop.mode === 'webcam' && !webcam.tracker.stable(performance.now())) {
    if (webcam.tracker.stage === 'ready') openModal('tracking');
    else if (modal !== 'camera') void startCamera();
    return;
  }
  if (modal === 'settings' && mission.screen === 'results') {
    openModal('results');
    return;
  }
  if (mission.screen === 'results') {
    openModal('results');
    return;
  }
  desktop.rearm();
  webcam.tracker.rearm(mission.cargo.closed, mission.active);
  mission.paused = false;
  accumulator = 0;
  lastFrame = performance.now();
  closeModal();
}

function togglePause() {
  if (!mission.active && !modal) return;
  if (modal === 'settings') resume();
  else if (!modal) openModal('settings');
}

async function startCamera() {
  desktop.mode = 'webcam';
  webcam.stop();
  openModal('camera');
  await webcam.start();
}

function selectMode(mode: ControlMode) {
  if (desktop.mode === mode) return;
  sound.unlock();
  if (mode === 'webcam') {
    void startCamera();
    return;
  }
  webcam.stop();
  desktop.mode = mode;
  desktop.rearm();
  if (modal === 'settings' || mission.active) openModal('settings');
  else if (modal && modal !== 'results') resume();
}

function begin(tutorial: boolean) {
  sound.unlock();
  closeModal();
  mission.start(tutorial);
  accumulator = 0;
  lastFrame = performance.now();
  desktop.rearm();
  webcam.tracker.rearm(false);
  if (desktop.mode === 'webcam' && !webcam.tracker.stable(performance.now())) openModal('tracking');
}

listen('start', () => begin(true));
listen('skip-lobby', () => begin(false));
listen('skip-active', () => begin(false));
listen('mute', () => { sound.unlock(); sound.muted = !sound.muted; updateMute(); saveSettings(); });
listen('settings', () => { if (modal === 'settings') resume(); else openModal('settings'); });
sidebarModes.forEach(node => node.addEventListener('click', () => selectMode(node.dataset.mode as ControlMode)));
dialog.addEventListener('keydown', event => {
  if (event.key !== 'Tab') return;
  const tabbable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), select, input'));
  const first = tabbable[0];
  const last = tabbable.at(-1);
  if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing()) openModal('settings');
});
window.addEventListener('blur', () => {
  if (playing()) openModal('settings');
});
window.addEventListener('pagehide', () => webcam.stop());

function refreshCameraButtons(now: number) {
  const ready = document.getElementById('continue') as HTMLButtonElement | null;
  const range = document.getElementById('confirm-range') as HTMLButtonElement | null;
  if (range) range.disabled = !webcam.tracker.rangeReady;
  if (ready && (modal === 'tracking' || modal === 'camera')) ready.disabled = !webcam.tracker.stable(now);
}

function refreshHUD(now: number) {
  const phase = mission.phase;
  const isTutorial = mission.screen === 'tutorial';
  const hasMission = mission.screen === 'mission' || mission.screen === 'results';
  $('lobby-actions').hidden = mission.screen !== 'lobby';
  $('active-actions').hidden = mission.screen === 'lobby';
  $('skip-active').hidden = !isTutorial;
  $('tally').hidden = !hasMission;
  if (mission.screen !== hudScreen) {
    $('brief-title').innerHTML = isTutorial ? 'Claw<br>Training' : 'Cargo<br>Recovery';
    hudScreen = mission.screen;
  }
  $('brief-copy').textContent = isTutorial
    ? mission.cargo.held ? 'Move the crate over the ◇ Power cells bay on the right. Open the claw to deliver it.'
      : 'Aim at the stationary ◇ crate. Close the claw when the crate is highlighted.'
    : hasMission ? PHASE_TEXT[phase] : 'A damaged bay is losing supplies. Pilot the rescue arm and sort cargo into its marked delivery bay.';
  phaseRows.forEach((row, index) => {
    row.classList.toggle('active', hasMission && index === phase);
    row.classList.toggle('done', hasMission && index < phase);
    if (hasMission && index === phase) row.setAttribute('aria-current', 'step');
    else row.removeAttribute('aria-current');
  });
  $('score').textContent = String(mission.score).padStart(3, '0');
  $('target').textContent = String(TARGET);
  const remaining = Math.ceil(Math.max(0, DURATION - mission.elapsed - 1e-8));
  $('time').textContent = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
  $('time').parentElement!.classList.toggle('urgent', remaining <= 12);
  $('delivered').textContent = String(mission.delivered);
  $('missed').textContent = String(mission.misses);
  $('streak').textContent = String(mission.streak);
  const gripText = mission.cargo.closed ? mission.cargo.held ? 'HOLDING' : 'CLOSED' : 'OPEN';
  if ($('grip-state').dataset.state !== gripText) {
    $('grip-state').dataset.state = gripText;
    $('grip-state').innerHTML = `<b>CLAW</b> ${gripText}`;
  }
  $('grip-state').classList.toggle('closed', mission.cargo.closed);
  const tracker = webcam.tracker;
  const tracked = Boolean(tracker.visible.move && tracker.visible.grip && !tracker.lost(now));
  $('tracking').textContent = desktop.mode === 'mouse' ? 'Mouse ready' : desktop.mode === 'keyboard' ? 'Keyboard ready'
    : webcam.running ? tracked ? 'Both hands tracked' : 'Waiting for hands' : 'Camera unavailable or starting';
  $('tracking-dot').classList.toggle('waiting', desktop.mode === 'webcam' && !tracked);
  $('control-hint').textContent = desktop.mode === 'mouse' ? 'Move the mouse to aim. Hold left click to grab, release to drop.'
    : desktop.mode === 'keyboard' ? 'Arrow keys aim. Hold Space to grab, release to drop.'
      : `${swapped ? 'Right' : 'Left'} hand aims. Pinch with your ${swapped ? 'left' : 'right'} hand to grab.`;
  sidebarModes.forEach(node => node.setAttribute('aria-pressed', String(node.dataset.mode === desktop.mode)));
  const toast = $('toast');
  toast.hidden = !mission.notice.title || mission.notice.until <= mission.clock || !!modal;
  if (!toast.hidden) {
    toast.dataset.tone = mission.notice.tone;
    if ($('toast-title').textContent !== mission.notice.title) $('toast-title').textContent = mission.notice.title;
    if ($('toast-detail').textContent !== mission.notice.detail) $('toast-detail').textContent = mission.notice.detail;
  }
  const slot = document.getElementById('preview-slot');
  feed.hidden = !webcam.video.srcObject || Boolean(modal && !slot);
  feed.classList.toggle('in-dialog', Boolean(slot));
  if (slot && !feed.hidden) {
    const anchor = slot.getBoundingClientRect();
    const area = gameArea.getBoundingClientRect();
    feed.style.left = `${anchor.left - area.left}px`;
    feed.style.top = `${anchor.top - area.top}px`;
    feed.style.width = `${anchor.width}px`;
  } else {
    feed.style.left = feed.style.top = feed.style.width = '';
  }
  for (const role of ['move', 'grip'] as const) {
    const marker = $(`${role}-label`);
    const hand = tracker.visible[role];
    marker.hidden = !hand;
    if (hand) {
      marker.style.left = `${hand.center.x * 100}%`;
      marker.style.top = `${hand.center.y * 100}%`;
    }
  }
}

let hudTime = -Infinity;
function frame(now: number) {
  const dt = Math.max(0, Math.min((now - lastFrame) / 1000, 1));
  lastFrame = now;
  webcam.sample(now);
  if (modal === 'camera' && shownStage !== (webcam.running ? webcam.tracker.stage : 'loading')) {
    renderDialog();
    dialog.focus({ preventScroll: true });
  }
  if (playing() && desktop.mode === 'webcam' && webcam.tracker.lost(now)) openModal('tracking');
  if (playing()) {
    accumulator += dt;
    while (accumulator >= STEP) {
      desktop.tick(STEP, mission.target);
      const control = desktop.mode === 'webcam' ? webcam.tracker : desktop;
      mission.step(STEP, control.target, control.closed);
      accumulator -= STEP;
    }
    if (!mission.active) openModal('results');
  } else {
    accumulator = 0;
  }
  if (now - hudTime >= period * 3) {
    refreshHUD(now);
    refreshCameraButtons(now);
    hudTime = now;
  }
  arena.draw(mission, now / 1000, Math.min(dt, 0.15));
  requestAnimationFrame(frame);
}

if (import.meta.env.DEV && import.meta.env.VITE_VERIFY === '1') {
  // Read-only observations for browser tests. All game actions use the real UI.
  Object.assign(window, { titanVerify: {
    state: () => ({
      screen: mission.screen, phase: mission.phase, elapsed: mission.elapsed, paused: mission.paused,
      held: mission.cargo.held?.id, claw: { x: mission.arm.tip.x, y: mission.arm.tip.y },
      cargo: mission.cargo.items.map(({ id, kind, motion, x, y }) => ({ id, kind, motion, x, y })),
      delivered: mission.delivered, misses: mission.misses, streak: mission.streak,
      score: mission.score, warning: mission.warning, mode: desktop.mode,
    }),
    project: ({ x, y }: Point) => {
      const ndc = new Vector3(x, y, 0).project(arena.camera);
      const rect = arena.renderer.domElement.getBoundingClientRect();
      return { x: rect.left + (ndc.x + 1) * rect.width / 2, y: rect.top + (1 - ndc.y) * rect.height / 2 };
    },
  } });
}

updateMute();
refreshHUD(performance.now());
requestAnimationFrame(frame);
