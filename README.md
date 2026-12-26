# TITAN PUPPET

Pilot an industrial rescue arm in a damaged cargo bay. A practice crate teaches the grab-and-release loop before the 90-second mission. Recover 800 points by matching each crate’s symbol to its delivery bay.

## Launch on Windows 11

Install desktop Google Chrome and Node.js LTS (22.12 or newer). Extract the source folder, open Windows Terminal in it, and run the following in PowerShell. Using `npm.cmd` also works on machines where PowerShell blocks script shims.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/) in Chrome. Keep the terminal open while playing. Choose **Start tutorial** or **Skip tutorial · Start mission**. If Vite reports a different port, open the URL shown in the terminal.

To build and run the production version:

```powershell
npm.cmd run build
npm.cmd run preview
```

Open [http://127.0.0.1:4173/](http://127.0.0.1:4173/). The `dist/` output can also be served by a static HTTP server. Webcam access requires a secure origin such as loopback or HTTPS.

## Controls

| Mode | Move the claw | Grab or release |
| --- | --- | --- |
| Mouse | Move the pointer over the arena | Hold left mouse button to close. Release to open. |
| Keyboard | Hold the arrow keys | Hold Space to close. Release to open. |
| Webcam | Move the calibrated palm in the mirrored preview | Pinch thumb and index finger on the grip hand. Release the pinch to open. |

Press **Esc** to pause. The pause menu includes control selection, Low and High graphics, mute, and **Swap Hands**. Pinch, button, and key samples are re-armed after pausing. For a held crate in Mouse or Keyboard mode, press and release the grip control once to open the claw after resuming.

For webcam calibration, select **Webcam**, grant camera permission, and show your left hand on its own until the **MOVE** label appears. Sweep a comfortable rectangle with the palm, then select **Confirm movement range**. Show your right hand until **GRIP** appears. Hold both hands in view and confirm. **Swap Hands** reverses the roles and runs calibration again. During a brief occlusion, the claw holds its position or grip for the missing role. Sustained tracking loss pauses the mission. Show both hands and confirm to continue. Match the active claw pose before making a fresh gesture. Open your grip hand if the claw is open, or pinch it if the claw is closed. If the camera fails, select **Use Mouse Controls** to continue the same mission.

## Mission

- The tutorial starts with a stationary ◇ power cell. Deliver it to the ◇ bay to begin the timed mission.
- In phase 1, recover ◇ power cells from the belt. At 30 seconds, + med supplies enter the sequence. At 56 seconds, overhead drops join belt traffic. Amber markers warn you where the next drop will land.
- Aim at a crate until the ring highlights it, then close the claw. Carry it above its matching pad and release it. The crate must make contact with the pad.
- Correct deliveries earn 100 points, plus 25 points for each prior consecutive delivery, capped at a 100-point bonus. A wrong bay resets the streak and leaves the crate available to pick up again. Cargo that crosses the extraction edge counts as a miss and resets the streak.
- Retry starts a new timed mission using the same shipment schedule. Remaining cargo stays unscored when time runs out.

## Camera privacy and model files

The browser requests a video-only stream after you select Webcam. Camera frames go directly from the local video element to MediaPipe’s on-device Hand Landmarker. The game does not upload, record, or store frames or landmarks. Browser storage holds only graphics, mute, and swap preferences. Switching to another input or leaving the page closes the camera tracks.

`npm ci` installs the locked npm packages. The postinstall script copies the pinned MediaPipe Vision Tasks 0.10.32 WASM and loader files to `public/vision/` so they are served locally in development and in the production build. If npm scripts were disabled, run `npm.cmd run assets` once.

By default, Webcam mode fetches Google’s versioned [Hand Landmarker float16 v1 model](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) from Google Cloud Storage when the camera starts. The request downloads the model. Inference stays in Chrome. Mouse and Keyboard modes work without that download. To use Webcam mode offline after installation, download a local copy and set the model URL before starting Vite or building:

```powershell
New-Item -ItemType Directory -Force public/models | Out-Null
curl.exe -fL https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task -o public/models/hand_landmarker.task
$env:VITE_HAND_MODEL_URL = "/models/hand_landmarker.task"
npm.cmd run dev
```

Set the same variable before `npm.cmd run build` to use that file in production. The source distribution includes the Apache 2.0 text for MediaPipe, the Three.js MIT license, and SIL Open Font License texts for the three bundled fonts in `public/licenses/`. The Google-hosted model is fetched separately. See the [MediaPipe Hand Landmarker documentation](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web) for model provenance and usage.

## Source and verification

| File | Responsibility |
| --- | --- |
| `src/input.ts`, `src/hands.ts`, `src/webcam.ts` | Desktop input, hand calibration and identity, webcam lifecycle |
| `src/arm.ts` | Reach boundaries and analytic two-link inverse kinematics |
| `src/cargo.ts` | Fixed-step gravity, conveyor, grip and delivery collision |
| `src/mission.ts` | Deterministic spawns, phases, score, timing and results |
| `src/arena.ts`, `src/audio.ts` | Procedural Three.js arena and synthesized sound |
| `src/main.ts` | Gameplay loop, HUD, and dialogs |

Run the simulation tests with `npm.cmd test`. To reproduce the browser verification, use two PowerShell tabs:

```powershell
# Terminal 1
$env:VITE_VERIFY = "1"
npm.cmd run dev -- --port 5173 --strictPort
```

```powershell
# Terminal 2
npx.cmd playwright install chromium
npm.cmd run test:browser
```

The browser test drives a full mouse round using UI input through the tutorial and all three phases, then tests retry and keyboard controls. Set `TITAN_CHROME` to an existing Chromium executable to skip the Playwright download. Set `TITAN_MODEL_FILE` to a local copy of Google's model to include a MediaPipe runtime smoke test that processes a synthetic canvas frame in video mode. The simulation tests inject geometric hand samples to cover calibration, swapped roles, crossing, ambiguous detections, pinch debounce, brief and sustained loss, pause and recovery.

The verified headless Chromium mouse round finished with **850 points, six deliveries, and ten misses**. It exercised the tutorial, all three phases, both bay outcomes, a falling-crate delivery, the 90-second timer, pause and retry. The production build and seven simulation tests passed.

A physical Windows webcam session is needed to check camera access on that machine, full two-hand calibration from real images, handedness and role labels during real crossings and occlusion, pinch thresholds across hand sizes and lighting, and tracking latency with High graphics.
